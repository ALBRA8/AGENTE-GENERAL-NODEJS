/**
 * scripts/clean_room_verify.ts — protocolo de verificación clean-room.
 *
 * Gates (en orden, todos reales):
 *   A. versión de Node >= 22.5
 *   B. node:sqlite disponible
 *   C. typecheck (tsc --noEmit)
 *   D. birth contract PASS
 *   E. paridad del ADN PASS
 *   F. pureza de contaminación PASS
 *   G. suite de tests (vitest run) PASS
 *
 * Última línea esperada: CLEAN-ROOM: PASS (n/n required)
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Runtime } from "../src/albra_seed/runtime/runtime.ts";
import { SeedConfig } from "../src/albra_seed/core/config.ts";
import { ParityChecker } from "../src/albra_seed/parity/checker.ts";
import { DNA_ENTRIES } from "../src/albra_seed/parity/dna.ts";
import { scan_directory, seed_source_dir } from "../src/albra_seed/contamination/scanner.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo_root = path.resolve(here, "..");

interface GateResult {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
}

function gate(id: string, name: string, passed: boolean, detail: string): GateResult {
  return { id, name, passed, detail };
}

const gates: GateResult[] = [];
const node_major_minor = process.versions.node.split(".").map(Number);
const node_ok = node_major_minor[0]! > 22 || (node_major_minor[0] === 22 && node_major_minor[1]! >= 5);
gates.push(gate("A", "node >= 22.5", node_ok, `node ${process.versions.node}`));

const sqlite_probe = spawnSync(process.execPath, ["-e", "require('node:sqlite'); console.log('ok')"], { encoding: "utf8" });
gates.push(gate("B", "node:sqlite", sqlite_probe.status === 0, sqlite_probe.stdout.trim() || (sqlite_probe.stderr.split("\n")[0] ?? "")));

const tsc = spawnSync("npx", ["tsc", "--noEmit"], { cwd: repo_root, encoding: "utf8" });
gates.push(gate("C", "typecheck", tsc.status === 0, tsc.status === 0 ? "tsc --noEmit sin errores" : (tsc.stdout || tsc.stderr).slice(0, 400)));

// D. birth contract (runtime real en memoria con SQLite temporal).
const tmp_db = path.join(mkdtempSync(path.join(tmpdir(), "albra-cleanroom-")), "memory.sqlite3");
let birth_ok = false;
let birth_detail = "";
try {
  const runtime = new Runtime(new SeedConfig({ memory_db_path: tmp_db, approval_db_path: path.join(path.dirname(tmp_db), "approvals.sqlite3") }));
  const snapshot = await runtime.birth();
  birth_ok =
    snapshot.runtime_ready && snapshot.mock_available &&
    snapshot.agent_loop_ok && snapshot.memory_ok && snapshot.audit_ok;
  birth_detail = `loop=${snapshot.agent_loop_ok} memory=${snapshot.memory_ok} audit=${snapshot.audit_ok} mock=${snapshot.mock_available}`;
  await runtime.shutdown();
} catch (error) {
  birth_detail = error instanceof Error ? error.message : String(error);
}
gates.push(gate("D", "birth contract", birth_ok, birth_detail));

const parity = new ParityChecker().verify_all(DNA_ENTRIES);
gates.push(gate("E", "parity DNA", parity.is_pure_seed, `${parity.verified}/${parity.total}`));

const contamination = scan_directory(seed_source_dir());
gates.push(gate("F", "contamination", contamination.is_clean, `${contamination.files_scanned} archivos, ${contamination.findings.length} hallazgos`));

const vitest = spawnSync("npx", ["vitest", "run", "--reporter=basic"], { cwd: repo_root, encoding: "utf8", timeout: 300000 });
const vitest_out = vitest.stdout || vitest.stderr || "";
gates.push(gate("G", "tests (vitest)", vitest.status === 0, vitest_out.split("\n").filter((l) => /Tests|Test Files|passed|failed/i.test(l)).slice(0, 4).join(" | ") || "sin salida"));

for (const g of gates) {
  console.error(`${g.passed ? "PASS" : "FAIL"}  [${g.id}] ${g.name} — ${g.detail}`);
}
const passed = gates.filter((g) => g.passed).length;
console.error(`CLEAN-ROOM: ${passed === gates.length ? "PASS" : "FAIL"} (${passed}/${gates.length} required)`);
process.exit(passed === gates.length ? 0 : 1);
