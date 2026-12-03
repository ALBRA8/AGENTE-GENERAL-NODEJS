/**
 * Test cross-repo (fase 2) — espejo de `cerebro-real.test.ts` del sketch:
 * lanza el PROCESO REAL del puente (`src/albra_specialization/crm/serve.ts`)
 * con el secreto HMAC compartido por entorno, más una API de bot falsa
 * (que simula el gateway del CRM), y valida el ciclo completo:
 *
 *   health -> dispatch firmado -> ACK -> EXECUTION_RESULT -> entrega en la
 *   API del bot -> apagado limpio SIGTERM.
 */

import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");

const HMAC_SECRET = "secreto-compartido-crossrepo";
const DEV_TOKEN = "gateway-token-crossrepo";
const BOT_KEY = "bot-key-crossrepo";
const PORT = 31_000 + Math.floor(Math.random() * 20_000);
const BASE_URL = `http://127.0.0.1:${PORT}`;

// ------------------------------------------------------- API de bot falsa

interface BotRequest {
  body: Record<string, unknown>;
  authorization: string | undefined;
  org_header: string | string[] | undefined;
}

let bot_requests: BotRequest[] = [];
let bot_server: http.Server | null = null;
let bot_port = 0;

beforeAll(async () => {
  bot_server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
      } catch {
        /* ignora */
      }
      bot_requests.push({
        body,
        authorization: req.headers.authorization,
        org_header: req.headers["x-org-id"],
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ accepted: true, messageId: "bot-real-1" }));
    });
  });
  await new Promise<void>((resolve) => bot_server!.listen(0, "127.0.0.1", () => resolve()));
  const address = bot_server.address();
  bot_port = typeof address === "object" && address ? address.port : 0;
});

afterAll(async () => {
  if (bot_server) {
    await new Promise<void>((resolve) => bot_server!.close(() => resolve()));
    bot_server = null;
  }
});

// ------------------------------------------------------------- utilidades

function signed_dispatch_headers(raw: string, org: string): Record<string, string> {
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", HMAC_SECRET)
    .update(Buffer.concat([Buffer.from(raw, "utf8"), Buffer.from(ts)]))
    .digest("hex");
  return {
    "content-type": "application/json",
    authorization: `Bearer ${DEV_TOKEN}`,
    "x-signature": signature,
    "x-timestamp": ts,
    "x-org-id": org,
  };
}

async function poll_health(timeout_ms = 30_000): Promise<boolean> {
  const deadline = Date.now() + timeout_ms;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE_URL}/api/v1/health`, { signal: AbortSignal.timeout(1500) });
      if (response.ok) {
        const body = (await response.json()) as Record<string, unknown>;
        if (body.status === "ok") return true;
      }
    } catch {
      /* aún no arranca */
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return false;
}

async function stop_process(child: ReturnType<typeof spawn>): Promise<void> {
  if (child.exitCode !== null) return;
  child.kill("SIGTERM");
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 5000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

// ------------------------------------------------------------------ tests

describe("Fase 2 — gateway real del puente (proceso real, secreto compartido)", () => {
  let child: ReturnType<typeof spawn> | null = null;
  let stderr_log = "";

  it("arranca el proceso real y responde health", async () => {
    child = spawn(
      process.execPath,
      ["--experimental-strip-types", path.join(ROOT, "src", "albra_specialization", "crm", "serve.ts")],
      {
        cwd: ROOT,
        env: {
          ...process.env,
          AGENT_RUNTIME_PORT: String(PORT),
          ALBRA_CRM_HMAC_SECRET: HMAC_SECRET,
          ALBRA_DEV_TOKEN: DEV_TOKEN,
          ALBRA_CRM_BOT_API_URL: `http://127.0.0.1:${bot_port}`,
          ALBRA_CRM_BOT_API_KEY: BOT_KEY,
          ALBRA_LOG_LEVEL: "warn",
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr_log += chunk.toString();
    });

    const healthy = await poll_health();
    if (!healthy) {
      throw new Error(`el puente no arrancó.\nstderr:\n${stderr_log}`);
    }
    const info = await (await fetch(`${BASE_URL}/api/v1/agent/info`)).json();
    expect((info as Record<string, unknown>)["seed_version"]).toBe("ALBRA_SEED_NODE_V1.0");
    // La especialización registró sus contratos en el runtime real.
    expect((info as Record<string, unknown>)["components"]).toContain("contract_registry");
  }, 45_000);

  it("dispatch firmado end-to-end: ACK -> EXECUTION_RESULT -> entrega en la API del bot", async () => {
    const event = {
      event: "conversation.turn.received",
      event_id: "evt-crossrepo-1",
      conversation: { id: "conv-crossrepo-1", channel: "whatsapp", test: false },
      contact: { id: "contact-77", identity: "573001112233", name: "Laura", stage: "nuevo", aiPaused: false },
      organization: { id: "org_cross_1", agentId: "org:org_cross_1", timezone: "America/Bogota", locale: "es-CO" },
      messageIds: ["msg-1"],
      turn: { text: "Buenas, ¿tienen disponibilidad esta semana?", media: [], sinceLastReplyMs: 900 },
      capabilities: { booking: true, stageMoves: ["agendado"], windowOpenUntil: "2026-01-01T00:00:00Z" },
    };
    const raw = JSON.stringify(event);
    const dispatch = await fetch(`${BASE_URL}/crm/dispatch`, {
      method: "POST",
      headers: signed_dispatch_headers(raw, "org_cross_1"),
      body: raw,
    });
    expect(dispatch.status).toBe(200);
    const ack = (await dispatch.json()) as Record<string, unknown>;
    expect(ack["accepted"]).toBe(true);
    expect(ack["event_id"]).toBe("evt-crossrepo-1");
    expect(ack["approvalRequired"]).toBe(false);
    const execution_id = ack["execution_id"] as string;
    expect(execution_id).toBeTruthy();

    // EXECUTION_RESULT: poll hasta que la ejecución registra RESPOND.
    let result_json: Record<string, unknown> | null = null;
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const response = await fetch(`${BASE_URL}/api/v1/execution/${execution_id}`, {
        headers: { authorization: `Bearer ${DEV_TOKEN}` },
      });
      if (response.ok) {
        const body = (await response.json()) as Record<string, unknown>;
        const phases = body["phases"] as string[];
        if (phases?.includes("RESPOND")) {
          result_json = body;
          break;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    expect(result_json).not.toBeNull();
    expect(result_json!["org_id"]).toBe("org_cross_1");
    expect(result_json!["principal_subject"]).toBe("agent:org:org_cross_1");

    // Entrega en la API del bot (el gateway del CRM la vería como mensaje).
    // Poll: la entrega ocurre después del RESPOND de la traza (async).
    let delivered = false;
    const delivery_deadline = Date.now() + 8_000;
    while (Date.now() < delivery_deadline && bot_requests.length === 0) {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    delivered = bot_requests.length >= 1;
    if (!delivered) {
      throw new Error(`la entrega no llegó a la API del bot.\nstderr:\n${stderr_log}`);
    }
    expect(bot_requests[0]!.authorization).toBe(`Bearer ${BOT_KEY}`);
    expect(bot_requests[0]!.org_header).toBe("org_cross_1");
    expect(bot_requests[0]!.body["dispatchId"]).toBe("evt-crossrepo-1");
    expect(bot_requests[0]!.body["dropIfSuperseded"]).toBe(true);
    expect(String(bot_requests[0]!.body["text"]).length).toBeGreaterThan(0);

    // Replay firmado desde otro "proceso" del gateway: mismo ACK, sin
    // segunda entrega (idempotencia cross-repo).
    const replay = await fetch(`${BASE_URL}/crm/dispatch`, {
      method: "POST",
      headers: signed_dispatch_headers(raw, "org_cross_1"),
      body: raw,
    });
    expect(replay.status).toBe(200);
    const replay_ack = (await replay.json()) as Record<string, unknown>;
    expect(replay_ack["replay"]).toBe(true);
    expect(bot_requests.length).toBe(1);
  }, 30_000);

  it("firma adulterada desde el gateway -> 401 tipado", async () => {
    const event = {
      event: "conversation.turn.received",
      event_id: "evt-crossrepo-2",
      conversation: { id: "conv-crossrepo-1", channel: "whatsapp", test: false },
      contact: { id: "contact-77", identity: "573001112233" },
      organization: { id: "org_cross_1", agentId: "org:org_cross_1", timezone: "America/Bogota", locale: "es-CO" },
      messageIds: ["msg-2"],
      turn: { text: "hola", media: [], sinceLastReplyMs: 0 },
      capabilities: { booking: true, stageMoves: [], windowOpenUntil: "2026-01-01T00:00:00Z" },
    };
    const raw = JSON.stringify(event);
    const headers = signed_dispatch_headers(raw, "org_cross_1");
    headers["x-signature"] = "f".repeat(64);
    const response = await fetch(`${BASE_URL}/crm/dispatch`, { method: "POST", headers, body: raw });
    expect(response.status).toBe(401);
    const json = (await response.json()) as { error: { message: string } };
    expect(json.error.message).toContain("firma");
    expect(bot_requests.length).toBe(1);
  });

  it("apagado limpio con SIGTERM", async () => {
    if (!child) throw new Error("el proceso no está vivo");
    await stop_process(child);
    expect(child.exitCode !== null || child.signalCode !== null).toBe(true);
    // El puerto quedó libre: un health posterior falla.
    let closed = false;
    try {
      await fetch(`${BASE_URL}/api/v1/health`, { signal: AbortSignal.timeout(1000) });
    } catch {
      closed = true;
    }
    expect(closed).toBe(true);
  }, 15_000);
});
