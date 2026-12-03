/**
 * scripts/contamination_scan.ts — pureza de dominio de la semilla.
 * Barre src/albra_seed buscando marcadores de dominio prohibidos.
 */

import { scan_directory, seed_source_dir } from "../src/albra_seed/contamination/scanner.ts";

const report = scan_directory(seed_source_dir());
console.log(JSON.stringify({
  files_scanned: report.files_scanned,
  is_clean: report.is_clean,
  findings_count: report.findings.length,
  findings: report.findings.slice(0, 20),
  markers: report.markers,
}, null, 2));

console.error(
  report.is_clean
    ? `CONTAMINATION: PASS (is_clean=true, ${report.files_scanned} archivos)`
    : `CONTAMINATION: FAIL (${report.findings.length} hallazgos)`,
);
process.exit(report.is_clean ? 0 : 1);
