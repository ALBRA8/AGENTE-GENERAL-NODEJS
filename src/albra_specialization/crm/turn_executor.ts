/**
 * TurnExecutor — consume un turno aceptado por el puente (fase 2).
 *
 * Ejecuta el agente de la organización (identidad D-014 `org:<org_id>`,
 * loop de 10 fases de la semilla) y entrega la respuesta POR LA API DEL BOT
 * DEL CRM — nunca por la respuesta HTTP del dispatch:
 *
 *   POST {ALBRA_CRM_BOT_API_URL}/api/bot/messages
 *   Authorization: Bearer <ALBRA_CRM_BOT_API_KEY>
 *   X-Org-Id: <organization.id>
 *   { conversationId, text, dispatchId: event_id, dropIfSuperseded: true }
 *
 * Reglas del contrato:
 * - `dispatchId` = `event.event_id` y `dropIfSuperseded: true` SIEMPRE.
 * - 409 `dispatch_superado` / `409 ai_paused` son NO-OPS LIMPIOS (dropped),
 *   no errores: un mensaje más nuevo superó el dispatch o la IA está en
 *   pausa para el contacto.
 * - 5xx / fallo de red: reintento corto con backoff; si agota, el outcome
 *   queda registrado en memoria + auditoría (honesto, sin fingir entrega).
 * - Sin bot API configurada en development: modo `dry` (el turno corre,
 *   la entrega se registra como no-op seco). En PRODUCTION el puente
 *   responde 503 antes de aceptar nada (fail-closed, ver bridge.ts).
 */

import type { Runtime } from "../../albra_seed/runtime/runtime.ts";
import { Agent } from "../../albra_seed/runtime/agent.ts";
import type { RunContext } from "../../albra_seed/core/types.ts";
import { create_specialized_identity } from "../../albra_seed/core/identity.ts";
import type { ExecutionRunner } from "../../albra_seed/execution/runner.ts";
import type { AuditLog } from "../../albra_seed/audit/normal.ts";
import type { MemoryManager } from "../../albra_seed/memory/manager.ts";

import type { ConversationTurnReceived } from "./contracts.ts";
import { SUPERSEDED_NOOP_CODES } from "./contracts.ts";

export interface BotApiConfig {
  base_url: string;
  api_key: string;
  timeout_ms?: number;
}

export interface DeliveryOutcome {
  delivered: boolean;
  /** true cuando el turno NO debe procesarse (superado / pausado / dry). */
  dropped: boolean;
  /** true cuando el drop es un no-op LIMPIO (409 del contrato o dry). */
  no_op: boolean;
  dry: boolean;
  status: number | null;
  reason: string | null;
  attempts: number;
}

export interface TurnExecutionResult {
  execution_id: string;
  org_id: string;
  content: string;
  delivery: DeliveryOutcome;
  memory_record_id: string | null;
}

export interface TurnExecutorOptions {
  bot_api?: BotApiConfig | null;
  max_attempts?: number;
  backoff_ms?: number;
}

const DELIVERY_PATH = "/api/bot/messages";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Construye la tarea del agente a partir del evento firmado. */
export function build_turn_task(event: ConversationTurnReceived): string {
  const contact_label = event.contact.name ?? event.contact.identity;
  const test_tag = event.conversation.test ? " [test]" : "";
  const text = event.turn.text.length > 0 ? event.turn.text : "(mensaje sin texto)";
  const stage = event.contact.stage ? ` · etapa ${event.contact.stage}` : "";
  return `[${event.conversation.channel}${test_tag}] ${contact_label}${stage} escribe: ${text}`;
}

export class TurnExecutor {
  private readonly runtime: Runtime;
  private readonly bot_api: BotApiConfig | null;
  private readonly max_attempts: number;
  private readonly backoff_ms: number;
  private agents = new Map<string, Agent>();

  constructor(runtime: Runtime, opts?: TurnExecutorOptions) {
    this.runtime = runtime;
    this.bot_api = opts?.bot_api ?? null;
    this.max_attempts = Math.max(1, opts?.max_attempts ?? 3);
    this.backoff_ms = opts?.backoff_ms ?? 150;
  }

  get bot_configured(): boolean {
    return this.bot_api !== null;
  }

  /** Agente por organización (identidad ligada D-014 `org:<org_id>`). */
  private agent_for(org_id: string): Agent {
    let agent = this.agents.get(org_id);
    if (!agent) {
      const identity = create_specialized_identity(`org:${org_id}`, "crm-dispatch", {
        description: "agente de organización instanciado por el puente de dispatch",
      });
      agent = new Agent(identity, this.runtime);
      this.agents.set(org_id, agent);
    }
    return agent;
  }

  /**
   * Ejecuta el turno completo: loop del agente (vía ExecutionRunner, con
   * traza consultable por EXECUTION_RESULT) + entrega vía bot API +
   * registro del outcome en memoria org y auditoría. Lanza si el LOOP
   * falla (la entrega fallida se registra, no lanza).
   */
  async execute_turn(event: ConversationTurnReceived, ctx: RunContext): Promise<TurnExecutionResult> {
    const agent = this.agent_for(ctx.org_id);
    const runner = this.runtime.get_component<ExecutionRunner>("execution_runner");
    const response = await runner.run(agent, ctx);
    const delivery = await this.deliver(response.content, event, ctx.correlation_id);

    // Outcome en memoria ORG-SCOPED (T9) + auditoría — nunca fingimos entrega.
    const memory = this.runtime.get_component<MemoryManager>("memory");
    const record = await memory.write({
      org_id: ctx.org_id,
      agent_id: ctx.agent_id,
      domain: "crm",
      user_id: event.contact.id,
      context_id: event.conversation.id,
      content: JSON.stringify({
        kind: "crm.delivery",
        event_id: event.event_id,
        conversation_id: event.conversation.id,
        channel: event.conversation.channel,
        delivered: delivery.delivered,
        dropped: delivery.dropped,
        no_op: delivery.no_op,
        dry: delivery.dry,
        status: delivery.status,
        reason: delivery.reason,
        response_chars: response.content.length,
      }),
      metadata: { event_id: event.event_id, delivery, phase: "dispatch_result" },
      confidence: 0.5,
    });
    const audit = this.runtime.try_get_component<AuditLog>("audit_logger");
    audit?.append({
      actor: `agent:${ctx.agent_id}`,
      action: "crm.delivery",
      resource: event.event_id,
      outcome: delivery.delivered ? "allow" : delivery.no_op ? "info" : "error",
      details: { delivery },
      correlation_id: ctx.correlation_id,
      org_id: ctx.org_id,
    });

    return {
      execution_id: ctx.execution_id,
      org_id: ctx.org_id,
      content: response.content,
      delivery,
      memory_record_id: record.id,
    };
  }

  /** Entrega con reintento corto y no-ops limpios del contrato. */
  async deliver(
    text: string,
    event: ConversationTurnReceived,
    correlation_id: string,
  ): Promise<DeliveryOutcome> {
    if (!this.bot_api) {
      // Development: no-op seco honesto (production 503 antes de llegar aquí).
      return {
        delivered: false,
        dropped: true,
        no_op: true,
        dry: true,
        status: null,
        reason: "bot_api_not_configured",
        attempts: 0,
      };
    }
    const url = new URL(DELIVERY_PATH, this.bot_api.base_url).toString();
    const body = JSON.stringify({
      conversationId: event.conversation.id,
      text,
      dispatchId: event.event_id,
      dropIfSuperseded: true,
    });
    const timeout_ms = this.bot_api.timeout_ms ?? 10_000;
    let last_error = "unknown_error";

    for (let attempt = 1; attempt <= this.max_attempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout_ms);
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${this.bot_api.api_key}`,
            "x-org-id": event.organization.id,
            "x-correlation-id": correlation_id,
          },
          body,
          signal: controller.signal,
        });
        if (response.ok) {
          return {
            delivered: true,
            dropped: false,
            no_op: false,
            dry: false,
            status: response.status,
            reason: null,
            attempts: attempt,
          };
        }
        if (response.status === 409) {
          const code = await superseded_code_of(response);
          if (code) {
            // No-op limpio del contrato: no es un error.
            return {
              delivered: false,
              dropped: true,
              no_op: true,
              dry: false,
              status: 409,
              reason: code,
              attempts: attempt,
            };
          }
          return {
            delivered: false,
            dropped: false,
            no_op: false,
            dry: false,
            status: 409,
            reason: "bot_api_conflict",
            attempts: attempt,
          };
        }
        if (response.status >= 500) {
          last_error = `bot_api_server_error_${response.status}`;
          // reintenta (backoff)
        } else {
          // 4xx permanente: sin reintento, registrado honestamente.
          return {
            delivered: false,
            dropped: false,
            no_op: false,
            dry: false,
            status: response.status,
            reason: `bot_api_client_error_${response.status}`,
            attempts: attempt,
          };
        }
      } catch (error) {
        last_error =
          error instanceof Error && error.name === "AbortError"
            ? "bot_api_timeout"
            : `bot_api_network_error: ${error instanceof Error ? error.message : String(error)}`;
        // reintenta
      } finally {
        clearTimeout(timer);
      }
      if (attempt < this.max_attempts) await sleep(this.backoff_ms * attempt);
    }
    return {
      delivered: false,
      dropped: false,
      no_op: false,
      dry: false,
      status: null,
      reason: last_error,
      attempts: this.max_attempts,
    };
  }
}

/** Lee el código de error del envelope 409 del gateway (D-013). */
async function superseded_code_of(response: Response): Promise<string | null> {
  try {
    const text = await response.text();
    const parsed = JSON.parse(text) as { error?: { code?: unknown }; code?: unknown };
    const code = parsed?.error?.code ?? parsed?.code;
    if (typeof code === "string" && (SUPERSEDED_NOOP_CODES as readonly string[]).includes(code)) {
      return code;
    }
    return null;
  } catch {
    return null;
  }
}
