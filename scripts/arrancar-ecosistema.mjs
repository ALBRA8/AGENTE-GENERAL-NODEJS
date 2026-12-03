#!/usr/bin/env node
/**
 * arrancar-ecosistema.mjs — boot local del ecosistema (fase 2, estilo
 * Windows: sin bash, sólo APIs multiplataforma de Node).
 *
 * - Levanta el puente de dispatch (src/albra_specialization/crm/serve.ts)
 *   en AGENT_RUNTIME_PORT (default 3005) via node --experimental-strip-types.
 * - Genera y PERSISTE los secretos de desarrollo en .logs-ecosistema/
 *   (reutilizados entre arranques; nunca se suben al repo).
 * - Pasa al CRM en modo local:
 *     BRAIN_DISPATCH_URL = http://127.0.0.1:<port>/crm/dispatch
 *     BRAIN_HEALTH_URL   = http://127.0.0.1:<port>/api/v1/health
 * - Hace poll de /api/v1/health hasta ready y registra pid/puerto en el
 *   estado para `node scripts/arrancar-ecosistema.mjs --stop`.
 *
 * Uso:
 *   node scripts/arrancar-ecosistema.mjs            # arranca (foreground)
 *   node scripts/arrancar-ecosistema.mjs --stop     # detiene el arranque previo
 *   AGENT_RUNTIME_PORT=3005 node scripts/arrancar-ecosistema.mjs
 */

import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const LOG_DIR = path.join(ROOT, ".logs-ecosistema");
const STATE_FILE = path.join(LOG_DIR, "ecosistema.json");
const RUNTIME_LOG = path.join(LOG_DIR, "runtime.log");

const DEFAULT_PORT = 3005;
const HEALTH_TIMEOUT_MS = 60_000;
const HEALTH_INTERVAL_MS = 500;

function log(message) {
  const line = `[ecosistema] ${message}`;
  console.log(line);
}

function die(message) {
  console.error(`[ecosistema] ERROR: ${message}`);
  process.exit(1);
}

function ensure_log_dir() {
  if (!existsSync(LOG_DIR)) mkdirSync(LOG_DIR, { recursive: true });
}

function random_secret(label) {
  return `albra_${label}_${randomBytes(24).toString("hex")}`;
}

/** Secretos dev persistentes: se generan UNA vez y se reutilizan. */
function load_or_create_secrets() {
  ensure_log_dir();
  let state = null;
  if (existsSync(STATE_FILE)) {
    try {
      state = JSON.parse(readFileSync(STATE_FILE, "utf8"));
    } catch {
      state = null;
    }
  }
  const secrets = state?.secrets ?? {};
  if (!secrets.hmac_secret) secrets.hmac_secret = random_secret("hmac");
  if (!secrets.dev_token) secrets.dev_token = random_secret("devtoken");
  if (!secrets.bot_api_key) secrets.bot_api_key = random_secret("botkey");
  return secrets;
}

function fingerprint(value) {
  return createHash("sha256").update(String(value)).digest("hex").slice(0, 12);
}

async function is_healthy(base_url) {
  try {
    const response = await fetch(`${base_url}/api/v1/health`, {
      signal: AbortSignal.timeout(2_000),
    });
    if (!response.ok) return false;
    const body = (await response.json()) ?? {};
    return body.status === "ok" || body.runtime_ready === true || body.phase === "ready";
  } catch {
    return false;
  }
}

async function wait_for_health(base_url, timeout_ms) {
  const deadline = Date.now() + timeout_ms;
  while (Date.now() < deadline) {
    if (await is_healthy(base_url)) return true;
    await new Promise((resolve) => setTimeout(resolve, HEALTH_INTERVAL_MS));
  }
  return false;
}

function stop_previous() {
  if (!existsSync(STATE_FILE)) {
    log("no hay arranque previo registrado (nada que detener)");
    return true;
  }
  let state = null;
  try {
    state = JSON.parse(readFileSync(STATE_FILE, "utf8"));
  } catch {
    state = null;
  }
  if (state?.pid) {
    try {
      process.kill(state.pid, "SIGTERM");
      log(`SIGTERM enviado al runtime (pid ${state.pid}, puerto ${state.port ?? "?"})`);
    } catch {
      log(`el pid ${state.pid} ya no existe (limpieza)`);
    }
  }
  rmSync(STATE_FILE, { force: true });
  return true;
}

async function main() {
  if (process.argv.includes("--stop")) {
    stop_previous();
    return;
  }

  const port = Number(process.env["AGENT_RUNTIME_PORT"] ?? DEFAULT_PORT) || DEFAULT_PORT;
  const base_url = `http://127.0.0.1:${port}`;
  const secrets = load_or_create_secrets();

  const bot_api_url =
    process.env["ALBRA_CRM_BOT_API_URL"] ?? "http://127.0.0.1:3000"; // CRM local
  const memory_db =
    process.env["ALBRA_MEMORY_DB"] ?? path.join(LOG_DIR, "memoria.sqlite3");
  const audit_log =
    process.env["ALBRA_AUDIT_LOG_PATH"] ?? path.join(LOG_DIR, "auditoria.jsonl");

  log(`puerto del runtime: ${port}`);
  log(`secretos dev: .logs-ecosistema/ecosistema.json (hmac=${fingerprint(secrets.hmac_secret)}, token=${fingerprint(secrets.dev_token)})`);
  log(`memoria durable: ${memory_db}`);

  const entry = path.join(ROOT, "src", "albra_specialization", "crm", "serve.ts");
  const child = spawn(
    process.execPath,
    ["--experimental-strip-types", entry],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        AGENT_RUNTIME_PORT: String(port),
        ALBRA_CRM_HMAC_SECRET: secrets.hmac_secret,
        ALBRA_DEV_TOKEN: secrets.dev_token,
        ALBRA_CRM_BOT_API_URL: bot_api_url,
        ALBRA_CRM_BOT_API_KEY: process.env["ALBRA_CRM_BOT_API_KEY"] ?? secrets.bot_api_key,
        ALBRA_MEMORY_DB: memory_db,
        ALBRA_AUDIT_LOG_PATH: audit_log,
        ALBRA_LOG_LEVEL: process.env["ALBRA_LOG_LEVEL"] ?? "info",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  ensure_log_dir();
  writeFileSync(RUNTIME_LOG, `=== boot ${new Date().toISOString()} (pid ${child.pid}) ===\n`, { flag: "a" });
  const append = (chunk) => {
    if (existsSync(LOG_DIR)) {
      writeFileSync(RUNTIME_LOG, chunk.toString(), { flag: "a" });
    }
  };
  child.stdout.on("data", (chunk) => {
    process.stdout.write(chunk);
    append(chunk);
  });
  child.stderr.on("data", (chunk) => {
    process.stderr.write(chunk);
    append(chunk);
  });

  writeFileSync(
    STATE_FILE,
    JSON.stringify(
      {
        pid: child.pid,
        port,
        base_url,
        started_at: new Date().toISOString(),
        dispatch_url: `${base_url}/crm/dispatch`,
        health_url: `${base_url}/api/v1/health`,
        secrets,
      },
      null,
      2,
    ),
  );

  child.on("exit", (code) => {
    log(`runtime terminó con código ${code}`);
    if (existsSync(STATE_FILE)) {
      try {
        const state = JSON.parse(readFileSync(STATE_FILE, "utf8"));
        if (state.pid === child.pid) rmSync(STATE_FILE, { force: true });
      } catch {
        /* best-effort */
      }
    }
  });

  log("esperando /api/v1/health ...");
  const healthy = await wait_for_health(base_url, HEALTH_TIMEOUT_MS);
  if (!healthy) {
    die(`el runtime no respondió health en ${HEALTH_TIMEOUT_MS / 1000}s — revisa ${RUNTIME_LOG}`);
  }

  log(`health OK — runtime listo en ${base_url}`);
  console.log("");
  console.log("  Variables para el CRM (modo local):");
  console.log(`    BRAIN_DISPATCH_URL=${base_url}/crm/dispatch`);
  console.log(`    BRAIN_HEALTH_URL=${base_url}/api/v1/health`);
  console.log(`    BRAIN_BEARER_TOKEN=${secrets.dev_token}`);
  console.log(`    BRAIN_HMAC_SECRET=${secrets.hmac_secret}`);
  console.log("");
  console.log(`  Detener:  node scripts/arrancar-ecosistema.mjs --stop`);
  console.log(`  Logs:     ${RUNTIME_LOG}`);
  console.log("");

  // Foreground: el runtime vive como hijo; Ctrl+C detiene a ambos.
  const forward = (signal) => {
    if (child.pid) {
      try {
        process.kill(child.pid, signal);
      } catch {
        /* ya salió */
      }
    }
    process.exit(0);
  };
  process.on("SIGINT", () => forward("SIGINT"));
  process.on("SIGTERM", () => forward("SIGTERM"));
}

main().catch((error) => {
  die(error instanceof Error ? error.stack ?? error.message : String(error));
});
