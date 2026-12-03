/**
 * scripts/birth_check.ts — ejecuta el birth contract y reporta el snapshot.
 * Éxito: los cuatro booleanos *_ok en true, runtime_ready, sin proveedores
 * externos en CORE_ONLY. Código de salida 0/1.
 */

import { Runtime } from "../src/albra_seed/runtime/runtime.ts";
import { SeedConfig } from "../src/albra_seed/core/config.ts";

const runtime = new Runtime(new SeedConfig({ environment: "development" }));
try {
  const snapshot = await runtime.birth();
  console.log(JSON.stringify(snapshot, null, 2));
  const ok =
    snapshot.runtime_ready &&
    snapshot.mock_available &&
    snapshot.agent_loop_ok &&
    snapshot.memory_ok &&
    snapshot.audit_ok;
  console.error(ok ? "BIRTH: PASS" : "BIRTH: FAIL");
  process.exit(ok ? 0 : 1);
} catch (error) {
  console.error("BIRTH: ERROR", error);
  process.exit(1);
} finally {
  await runtime.shutdown();
}
