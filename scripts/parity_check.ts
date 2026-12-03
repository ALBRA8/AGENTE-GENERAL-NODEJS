/**
 * scripts/parity_check.ts — verificación genética del ADN.
 * Éxito: exit 0 con is_pure_seed=true y todas las entradas verificadas.
 */

import { ParityChecker } from "../src/albra_seed/parity/checker.ts";
import { DNA_ENTRIES, DNA_TOTAL } from "../src/albra_seed/parity/dna.ts";

const checker = new ParityChecker();
const report = checker.verify_all(DNA_ENTRIES);

console.log(JSON.stringify({
  dna_total: DNA_TOTAL,
  verified: report.verified,
  total: report.total,
  is_pure_seed: report.is_pure_seed,
  missing: report.missing,
}, null, 2));

console.error(
  report.is_pure_seed
    ? `PARITY: PASS (${report.verified}/${report.total} entradas de ADN)`
    : `PARITY: FAIL (${report.verified}/${report.total}) — faltan ${report.missing.length}`,
);
process.exit(report.is_pure_seed ? 0 : 1);
