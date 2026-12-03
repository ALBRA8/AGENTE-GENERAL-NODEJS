/**
 * Servidor API de la semilla — node:http puro.
 *
 * Endpoints (contrato del README de la semilla):
 * - GET  /api/v1/health                  público
 * - GET  /api/v1/readiness               público
 * - GET  /api/v1/agent/info              público
 * - GET  /api/v1/agent/capabilities      público
 * - POST /api/v1/execution               Bearer + execution:run (+firewall/policy; HITL => 202)
 * - GET  /api/v1/execution/:id           Bearer + execution:read (owner-scoped)
 * - GET  /api/v1/approvals/pending       Bearer + approval:list  -> {storage_scope, approvals}
 * - POST /api/v1/approvals/:id/decision  Bearer + approval:decide
 * - GET  /internal/diagnostics           Bearer + diagnostics:read
 *
 * Fail-closed: sin autenticador real (o autenticador dev en producción),
 * TODOS los endpoints autenticados responden 503 — safe-by-default.
 * Errores con envelope congelado {"error":{code,message,details?}} (D-013).
 */

import http, { type IncomingMessage, type ServerResponse } from "node:http";

import type { Principal } from "../core/types.ts";
import { SeedError, ContractViolationError } from "../core/errors.ts";
import type { Runtime } from "../runtime/runtime.ts";
import { Agent } from "../runtime/agent.ts";
import { create_default_identity } from "../core/identity.ts";
import { ContextManager } from "../context/manager.ts";
import type { ApprovalEngine } from "../approvals/engine.ts";
import type { Doctor } from "../doctor/doctor.ts";
import type { ExecutionRunner } from "../execution/runner.ts";
import type { PolicyEngine } from "../policy/engine.ts";
import type { ActionFirewall } from "../firewall/firewall.ts";
import type { Authenticator } from "../security/auth.ts";
import { has_permission } from "../security/roles.ts";
import {
  json_response,
  parse_bearer,
  read_json_body,
  request_id_of,
  send_error,
} from "./http_utils.ts";
import { Router } from "./router.ts";
import {
  approval_decision_contract,
  execution_request_contract,
} from "../contracts/schemas.ts";

export interface ApiServerOptions {
  install_dev_rules?: boolean;
  /**
   * Punto de extensión genérico (equivale al hook `extra_extensions` del
   * original Python): la especialización registra SUS rutas sobre el router
   * de la semilla sin que la semilla conozca el dominio. La dependencia
   * sigue siendo unidireccional (especialización -> semilla).
   */
  register_routes?: (router: Router) => void;
}

const SEED_RULES_PREFIX = "seed.";

/** Bootstrap de desarrollo (equivalente a render_app.py). */
export function install_dev_rules(runtime: Runtime): void {
  const firewall = runtime.get_component<ActionFirewall>("firewall");
  firewall.add_rule({
    id: "seed.dev.allow_all",
    action: "*",
    verdict: "allow",
    priority: 100,
    description: "SOLO desarrollo: permite todas las acciones (boot de dev)",
  });
  const policy = runtime.get_component<PolicyEngine>("policy_engine");
  policy.add_rule({
    id: "seed.dev.execution_run",
    action: "api.execution.run",
    effect: "allow",
    permission: "execution:run",
    description: "dev: ejecutar agentes con permiso execution:run",
  });
  policy.add_rule({
    id: "seed.dev.tools",
    action: "tool.*",
    effect: "allow",
    description: "dev: permitir tools de infraestructura",
  });
}

function is_production(runtime: Runtime): boolean {
  return (
    runtime.config.environment === "production" ||
    process.env["RENDER"] !== undefined ||
    process.env["DYNO"] !== undefined
  );
}

/** Autenticación fail-closed. Devuelve principal o YA respondió error. */
async function authenticate(
  runtime: Runtime,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<Principal | null> {
  const authenticator = runtime.try_get_component<Authenticator>("authenticator");
  const production = is_production(runtime);
  const fail_closed =
    !authenticator ||
    authenticator.kind === "noop" ||
    (production && authenticator.kind === "dev");

  if (fail_closed) {
    send_error(
      res,
      503,
      "service_unavailable",
      "sin autenticador real configurado: endpoints autenticados denegados (fail-closed)",
    );
    return null;
  }
  const token = parse_bearer(req);
  if (!token) {
    send_error(res, 401, "unauthorized", "falta token Bearer");
    return null;
  }
  const principal = await authenticator.verify(token);
  if (!principal) {
    send_error(res, 401, "invalid_token", "token inválido o expirado");
    return null;
  }
  return principal;
}

function require_permission(
  res: ServerResponse,
  principal: Principal,
  permission: string,
): boolean {
  if (!has_permission(principal, permission)) {
    send_error(res, 403, "unauthorized_scope", `sin permiso ${permission}`);
    return false;
  }
  return true;
}

/** Mapa SeedError -> status HTTP del envelope congelado. */
function seed_error_status(code: string): number {
  switch (code) {
    case "validation_error":
    case "contract_violation":
    case "invalid_json":
    case "empty_body":
    case "payload_too_large":
      return 422;
    case "not_found":
      return 404;
    case "permission_denied":
    case "firewall_denied":
      return 403;
    case "rate_limited":
      return 429;
    case "approval_required":
      return 202;
    case "kill_switch_active":
      return 403;
    default:
      return 500;
  }
}

function handle_error(res: ServerResponse, error: unknown): void {
  if (error instanceof ContractViolationError || error instanceof SeedError) {
    send_error(res, seed_error_status(error.code), error.code, error.message, error.details);
    return;
  }
  // Errores planos con `code` (p. ej. invalid_json de http_utils) también
  // usan el catálogo congelado.
  const code = (error as { code?: string }).code;
  if (typeof code === "string" && code.length > 0) {
    send_error(res, seed_error_status(code), code, error instanceof Error ? error.message : String(error));
    return;
  }
  send_error(res, 500, "internal_error", error instanceof Error ? error.message : String(error));
}

/** Construye el http.Server completo de la semilla. */
export function create_api_server(runtime: Runtime, opts?: ApiServerOptions): http.Server {
  if (opts?.install_dev_rules) install_dev_rules(runtime);

  const router = new Router();

  // ---------------------------------------------------------- endpoints públicos
  router.get("/api/v1/health", (_req, res) => {
    const monitor = runtime.try_get_component<{ snapshot(): unknown }>("health_monitor");
    const readiness = runtime.try_get_component<{ snapshot(): unknown }>("readiness");
    json_response(res, 200, {
      status: runtime.readiness() ? "ok" : "starting",
      seed_version: runtime.config.agent_name,
      phase: runtime.lifecycle.phase,
      runtime_ready: runtime.readiness(),
      readiness: readiness?.snapshot() ?? null,
      health: monitor?.snapshot() ?? null,
      core_only: runtime.config.is_core_only(),
      at: new Date().toISOString(),
    });
  });

  router.get("/api/v1/readiness", (_req, res) => {
    json_response(res, 200, { ready: runtime.readiness(), phase: runtime.lifecycle.phase });
  });

  router.get("/api/v1/agent/info", (_req, res) => {
    json_response(res, 200, {
      name: runtime.config.agent_name,
      seed_version: "ALBRA_SEED_NODE_V1.0",
      runtime_version: "1.0.0",
      environment: runtime.config.environment,
      core_only: runtime.config.is_core_only(),
      components: runtime.component_names(),
    });
  });

  router.get("/api/v1/agent/capabilities", (_req, res) => {
    const registry = runtime.try_get_component<{ list(): unknown[] }>("capabilities");
    json_response(res, 200, { capabilities: registry?.list() ?? [] });
  });

  // ------------------------------------------------------- execution (auth)
  router.post("/api/v1/execution", async (req, res) => {
    const principal = await authenticate(runtime, req, res);
    if (!principal) return;
    if (!require_permission(res, principal, "execution:run")) return;
    try {
      const body = execution_request_contract.parse(await read_json_body(req));
      const execution_agent = new Agent(create_default_identity(runtime.config.agent_name), runtime);
      const runner = runtime.get_component<ExecutionRunner>("execution_runner");

      // Firewall: acción externa de API — default deny sin regla.
      const firewall = runtime.get_component<ActionFirewall>("firewall");
      const verdict = firewall.evaluate({
        action: "api.execution.run",
        actor: principal.subject,
        org_id: body.org_id ?? principal.org_id ?? "",
      });
      if (verdict.verdict === "DENY") {
        send_error(res, 403, "firewall_denied", `acción denegada por firewall: ${verdict.reason}`);
        return;
      }

      const dry_run = verdict.verdict === "DRY_RUN";
      if (dry_run) {
        json_response(res, 200, {
          dry_run: true,
          would_execute: { task: body.task, org_id: body.org_id ?? null },
          verdict: "simulated_no_side_effect",
        });
        return;
      }

      // Policy: si pide HITL, crear aprobación y responder 202.
      const policy = runtime.get_component<PolicyEngine>("policy_engine");
      const policy_decision = policy.evaluate({
        action: "api.execution.run",
        principal,
        org_id: body.org_id ?? principal.org_id ?? "",
      });
      if (policy_decision.verdict === "REQUIRE_HITL") {
        const engine = runtime.get_component<ApprovalEngine>("approval_engine");
        const approval = await engine.request({
          action: "api.execution.run",
          actor: principal.subject,
          org_id: body.org_id ?? principal.org_id ?? "",
          reason: "la política exige aprobación humana para esta ejecución",
          risk: "medium",
        });
        json_response(res, 202, {
          approval_required: true,
          approval_id: approval.id,
          storage_scope: engine.store.storage_scope,
        });
        return;
      }
      if (policy_decision.verdict === "DENY") {
        send_error(res, 403, "unauthorized_scope", `política denegada: ${policy_decision.reason}`);
        return;
      }

      const context_manager = runtime.get_component<ContextManager>("context_manager");
      const ctx = context_manager.create_context(body.task, {
        org_id: body.org_id ?? principal.org_id ?? "",
        agent_id: runtime.config.agent_name,
        parent_execution_id: body.parent_execution_id ?? null,
      });
      const response = await runner.run(execution_agent, ctx);
      json_response(res, 200, {
        execution_id: response.execution_id,
        correlation_id: response.correlation_id,
        content: response.content,
        metadata: response.metadata,
      });
    } catch (error) {
      handle_error(res, error);
    }
  });

  router.get("/api/v1/execution/:id", async (req, res, params) => {
    const principal = await authenticate(runtime, req, res);
    if (!principal) return;
    if (!require_permission(res, principal, "execution:read")) return;
    try {
      const runner = runtime.get_component<ExecutionRunner>("execution_runner");
      const trace = runner.get_trace(params["id"] ?? "");
      if (!trace) {
        send_error(res, 404, "not_found", "traza de ejecución no encontrada");
        return;
      }
      const owner = trace.principal_subject;
      const can_read_any = has_permission(principal, "execution:read:any");
      if (!can_read_any && owner !== null && owner !== `agent:${principal.subject}` && owner !== principal.subject) {
        send_error(res, 403, "forbidden", "traza de otra owner (owner-scoped)");
        return;
      }
      json_response(res, 200, {
        ...trace.to_summary(),
        org_id: trace.org_id,
        principal_subject: trace.principal_subject,
        steps: trace.steps,
      });
    } catch (error) {
      handle_error(res, error);
    }
  });

  // -------------------------------------------------------- approvals (auth)
  router.get("/api/v1/approvals/pending", async (req, res) => {
    const principal = await authenticate(runtime, req, res);
    if (!principal) return;
    if (!require_permission(res, principal, "approval:list")) return;
    const engine = runtime.get_component<ApprovalEngine>("approval_engine");
    const org_filter = principal.org_id ?? undefined;
    const approvals = await engine.pending(org_filter);
    json_response(res, 200, { storage_scope: engine.store.storage_scope, approvals });
  });

  router.post("/api/v1/approvals/:id/decision", async (req, res, params) => {
    const principal = await authenticate(runtime, req, res);
    if (!principal) return;
    if (!require_permission(res, principal, "approval:decide")) return;
    try {
      const body = approval_decision_contract.parse(await read_json_body(req));
      const engine = runtime.get_component<ApprovalEngine>("approval_engine");
      const request = await engine.decide(params["id"] ?? "", body);
      json_response(res, 200, request);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "not_found") {
        send_error(res, 404, "not_found", error instanceof Error ? error.message : "no encontrada");
        return;
      }
      if (code === "validation_error") {
        send_error(res, 409, "already_decided", error instanceof Error ? error.message : "ya decidida");
        return;
      }
      handle_error(res, error);
    }
  });

  // ------------------------------------------------------- diagnostics (auth)
  router.get("/internal/diagnostics", async (req, res) => {
    const principal = await authenticate(runtime, req, res);
    if (!principal) return;
    if (!require_permission(res, principal, "diagnostics:read")) return;
    const doctor = runtime.get_component<Doctor>("doctor");
    const report = await doctor.diagnose(runtime);
    json_response(res, 200, report);
  });

  // Rutas de especialización (si el llamador pasó el hook).
  opts?.register_routes?.(router);

  // ---------------------------------------------------------------- dispatcher
  const server = http.createServer(async (req, res) => {
    const request_id = request_id_of(req);
    if (request_id) res.setHeader("x-request-id", request_id);
    const url = new URL(req.url ?? "/", "http://localhost");
    const pathname = url.pathname.replace(/\/+$/, "") || "/";
    const match = router.match(req.method ?? "GET", pathname);
    if (!match) {
      send_error(res, 404, "not_found", `ruta no encontrada: ${pathname}`);
      return;
    }
    try {
      await match.handler(req, res, match.params);
    } catch (error) {
      if (!res.headersSent) handle_error(res, error);
      else res.destroy();
    }
  });

  return server;
}

/** Arranca el servidor en host/puerto y devuelve una función de parada. */
export function start_api_server(
  runtime: Runtime,
  opts?: ApiServerOptions & { port?: number; host?: string },
): Promise<{ server: http.Server; port: number; stop: () => Promise<void> }> {
  const server = create_api_server(runtime, opts);
  const port = opts?.port ?? runtime.config.api_port;
  const host = opts?.host ?? "127.0.0.1";
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      const address = server.address();
      const real_port = typeof address === "object" && address ? address.port : port;
      resolve({
        server,
        port: real_port,
        stop: () =>
          new Promise<void>((resolve_stop) => {
            server.close(() => resolve_stop());
          }),
      });
    });
  });
}
