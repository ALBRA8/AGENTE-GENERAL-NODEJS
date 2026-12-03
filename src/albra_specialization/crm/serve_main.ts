/**
 * Lógica arrancable del puente de dispatch (sin efectos al importar).
 *
 * `serve.ts` es el ejecutable fino que llama a `start_crm_bridge_serve()`;
 * este módulo también permite incrustar el arranque desde la especialización
 * (scripts/arrancar-ecosistema.mjs usa el proceso hijo de serve.ts).
 */

import { load_env_file } from "../../albra_seed/config/loader.ts";
import { SeedConfig } from "../../albra_seed/core/config.ts";
import { Runtime } from "../../albra_seed/runtime/runtime.ts";
import { DevTokenAuthenticator } from "../../albra_seed/security/auth.ts";
import { install_crm_dispatch, type CrmInstallResult } from "./bridge.ts";

const DEFAULT_BRIDGE_PORT = 3005;

/** Boot completo: birth + reglas dev + puente en AGENT_RUNTIME_PORT. */
export async function start_crm_bridge_serve(): Promise<void> {
  load_env_file();
  const config = SeedConfig.from_env();
  const runtime = new Runtime(config);
  const is_dev = config.environment === "development";

  if (is_dev) {
    // Primacía del registro explícito (birth contract §5): el principal del
    // gateway con el grant crm:dispatch — default-deny sin él.
    runtime.register(
      "authenticator",
      new DevTokenAuthenticator(config.dev_token, {
        subject: process.env["ALBRA_CRM_GATEWAY_SUBJECT"] ?? "crm-gateway",
        roles: ["reviewer"],
        permissions: ["crm:dispatch", "execution:read:any", "approval:list", "approval:decide"],
      }),
    );
  }

  await runtime.startup();
  const birth = await runtime.birth();
  runtime.logger.info("crm_bridge.birth", {
    seed_version: birth.seed_version,
    runtime_ready: birth.runtime_ready,
    core_only: config.is_core_only(),
  });

  const listening: CrmInstallResult = await install_crm_dispatch(runtime, {
    port: Number(process.env["AGENT_RUNTIME_PORT"] ?? DEFAULT_BRIDGE_PORT),
    host: process.env["AGENT_RUNTIME_HOST"] ?? "127.0.0.1",
    // install_dev_rules por defecto: true en development (reglas de la
    // semilla + regla allow del firewall para el dispatch), false en prod.
    hmac_secret: process.env["ALBRA_CRM_HMAC_SECRET"] ?? null,
    bot_api:
      process.env["ALBRA_CRM_BOT_API_URL"] && process.env["ALBRA_CRM_BOT_API_KEY"]
        ? {
            base_url: process.env["ALBRA_CRM_BOT_API_URL"]!,
            api_key: process.env["ALBRA_CRM_BOT_API_KEY"]!,
          }
        : null,
  });

  console.error(`[albra-crm-bridge] API + dispatch escuchando en http://127.0.0.1:${listening.port}`);
  console.error(`[albra-crm-bridge] health:   GET  /api/v1/health`);
  console.error(
    `[albra-crm-bridge] dispatch: POST /crm/dispatch  (HMAC=${listening.bridge.hmac_configured ? "configurado" : "SIN SECRETO -> 503"})`,
  );
  console.error(
    `[albra-crm-bridge] bot API:  ${listening.bridge.executor.bot_configured ? "configurada" : "NO configurada (dev: entrega dry)"}`,
  );
  console.error(`[albra-crm-bridge] BRAIN_DISPATCH_URL=http://127.0.0.1:${listening.port}/crm/dispatch`);
  console.error(`[albra-crm-bridge] BRAIN_HEALTH_URL=http://127.0.0.1:${listening.port}/api/v1/health`);

  const shutdown = async (): Promise<void> => {
    runtime.logger.info("crm_bridge.shutdown", {});
    await listening.bridge.pending_work();
    await listening.stop();
    await runtime.shutdown();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}
