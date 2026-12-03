/**
 * scripts/audit_matrix.ts — matriz de componentes con estado honesto.
 *
 * Genera docs/AUDIT_MATRIX.md con el estado de cada componente:
 * IMPLEMENTED (fase 1, con pruebas) / PHASE_2 / PHASE_3 (roadmap).
 * La matriz NO infla: un componente no implementado se marca como tal.
 */

import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface MatrixRow {
  component: string;
  pillar: string;
  status: "IMPLEMENTED" | "PHASE_2" | "PHASE_3";
  notes: string;
}

const ROWS: MatrixRow[] = [
  { component: "core (types/identity/config/constants/base/errors)", pillar: "Technical Core", status: "IMPLEMENTED", notes: "core inmutable + SeedConfig CORE_ONLY" },
  { component: "config (loader/validator/manager)", pillar: "Technical Core", status: "IMPLEMENTED", notes: "carga .env + validación honesta" },
  { component: "context (correlation/manager)", pillar: "Cognitive", status: "IMPLEMENTED", notes: "AsyncLocalStorage = contextvars" },
  { component: "contracts (base/registry/schemas)", pillar: "Cognitive", status: "IMPLEMENTED", notes: "Zod en fronteras" },
  { component: "providers (mock/registry/router/openai/zai/nvidia/ollama)", pillar: "Cognitive", status: "IMPLEMENTED", notes: "fallback termina en Mock" },
  { component: "reasoning (engine/planner/prompts/default)", pillar: "Cognitive", status: "IMPLEMENTED", notes: "esqueleto canónico + LLM opcional con fallback; plantillas builtin" },
  { component: "memory (isolator/inmemory/sqlite/provenance/manager/retriever/lifecycle)", pillar: "Memory", status: "IMPLEMENTED", notes: "org_id primera clave, migración aditiva" },
  { component: "memory vector_store", pillar: "Memory", status: "PHASE_3", notes: "embedding store opcional" },
  { component: "memory decision_store + consolidation", pillar: "Memory", status: "IMPLEMENTED", notes: "DecisionMemory T9 + episodic→semantic; FACT compuerta dura" },
  { component: "provenance (chain/store)", pillar: "Memory", status: "IMPLEMENTED", notes: "linaje encadenado en RAM" },
  { component: "evidence (manager)", pillar: "Memory", status: "IMPLEMENTED", notes: "UNKNOWN jamás promueve a FACT" },
  { component: "security (auth/roles/secrets/audit_acl)", pillar: "Security", status: "IMPLEMENTED", notes: "bearer timing-safe + RBAC" },
  { component: "firewall (rules/rate_limit/cooldown/kill_switch/firewall)", pillar: "Security", status: "IMPLEMENTED", notes: "DEFAULT DENY en orden invariante" },
  { component: "policy (rules/engine)", pillar: "Security", status: "IMPLEMENTED", notes: "deny > allow(+permiso/hitl) > deny" },
  { component: "autonomy (levels/matrix/profile/manager)", pillar: "Security", status: "IMPLEMENTED", notes: "autonomía Y permiso" },
  { component: "approvals (engine/memory_store/sqlite_store/escalation/evidence)", pillar: "Security", status: "IMPLEMENTED", notes: "HITL con wait() nativo" },
  { component: "approvals suspension (suspended store)", pillar: "Security", status: "IMPLEMENTED", notes: "coordinador in-process + SQLite multi-instancia" },
  { component: "execution (trace/idempotency/runner/replay)", pillar: "Execution", status: "IMPLEMENTED", notes: "ledger de idempotencia en RAM" },
  { component: "execution dispatch ledger durable", pillar: "Execution", status: "IMPLEMENTED", notes: "prepare/claim/complete/fail en SQLite" },
  { component: "workflows (graph/engine/executor)", pillar: "Execution", status: "IMPLEMENTED", notes: "DAG con HITL interrupt" },
  { component: "jobs (manager/queue/sqlite_queue/history)", pillar: "Execution", status: "IMPLEMENTED", notes: "colas durable" },
  { component: "scheduler (triggers/tasks)", pillar: "Execution", status: "IMPLEMENTED", notes: "cron/interval/one-shot" },
  { component: "resilience (timeout/retry/circuit/fallback/degradation)", pillar: "Execution", status: "IMPLEMENTED", notes: "resilience/index.ts" },
  { component: "observability (logger/metrics/health/readiness/tracer)", pillar: "Observability", status: "IMPLEMENTED", notes: "redacción de secretos profunda" },
  { component: "audit (normal/tamper_evident/verifier)", pillar: "Observability", status: "IMPLEMENTED", notes: "dos logs separados jamás conflacionados" },
  { component: "doctor (checks/report)", pillar: "Observability", status: "IMPLEMENTED", notes: "10 checks con sondeo real" },
  { component: "recovery (classifier/strategies/manager)", pillar: "Observability", status: "IMPLEMENTED", notes: "rechaza estrategias peligrosas" },
  { component: "mcp (server/client/registry)", pillar: "Integration", status: "PHASE_3", notes: "Model Context Protocol" },
  { component: "handoff (manager/registry/timeout)", pillar: "Integration", status: "PHASE_3", notes: "delegación entre agentes" },
  { component: "communication (router/adapters)", pillar: "Integration", status: "PHASE_3", notes: "canales de comunicación" },
  { component: "multimodal (text/voice/image/document)", pillar: "Integration", status: "PHASE_3", notes: "adaptadores de modalidad" },
  { component: "files (handler/extractor/metadata)", pillar: "Integration", status: "PHASE_3", notes: "manejo de archivos" },
  { component: "a2a (card/wire/transport/security)", pillar: "Integration", status: "PHASE_3", notes: "agent-to-agent 1.0" },
  { component: "tools (contract/registry/executor/dry_run/infra)", pillar: "Extensibility", status: "IMPLEMENTED", notes: "5 infra tools low-risk" },
  { component: "skills (contract/registry/validator/executor)", pillar: "Extensibility", status: "IMPLEMENTED", notes: "validación estructural" },
  { component: "skills lifecycle/evolution", pillar: "Extensibility", status: "IMPLEMENTED", notes: "estados con historial + propuestas HITL (skillprop_)" },
  { component: "plugins (manager/loader/manifest/validator)", pillar: "Extensibility", status: "IMPLEMENTED", notes: "descubrimiento por directorio + dependencias" },
  { component: "capabilities (registry/resolver/matrix)", pillar: "Extensibility", status: "IMPLEMENTED", notes: "7 capacidades semilla" },
  { component: "api (http_utils/router/server/serve)", pillar: "Interfaces", status: "IMPLEMENTED", notes: "node:http puro, envelope D-013, fail-closed" },
  { component: "cli (cli/formatter)", pillar: "Interfaces", status: "IMPLEMENTED", notes: "albra-node health/doctor/birth/..." },
  { component: "crm dispatch bridge (especialización)", pillar: "Specialization", status: "IMPLEMENTED", notes: "pipeline HMAC /crm/dispatch sobre la semilla" },
  { component: "dashboard (UI web)", pillar: "Interfaces", status: "PHASE_3", notes: "fuera del alcance del gemelo fase 1" },
  { component: "parity (dna/checker)", pillar: "Verification", status: "IMPLEMENTED", notes: `${"79"} entradas de ADN fase 1` },
  { component: "contamination (scanner)", pillar: "Verification", status: "IMPLEMENTED", notes: "pureza de dominio" },
];

const here = path.dirname(fileURLToPath(import.meta.url));
const docs_dir = path.resolve(here, "..", "docs");
mkdirSync(docs_dir, { recursive: true });

const lines: string[] = [
  "# AUDIT MATRIX — albra-seed-node (fase 1)",
  "",
  "> Generado por `npm run audit:matrix`. Estado HONESTO por componente.",
  "",
  "| Componente | Pilar | Estado | Notas |",
  "|---|---|---|---|",
  ...ROWS.map(
    (r) => `| ${r.component} | ${r.pillar} | ${r.status} | ${r.notes} |`,
  ),
  "",
  `**Resumen**: ${ROWS.filter((r) => r.status === "IMPLEMENTED").length} IMPLEMENTED · ${ROWS.filter((r) => r.status === "PHASE_2").length} PHASE_2 · ${ROWS.filter((r) => r.status === "PHASE_3").length} PHASE_3`,
  "",
];

const out_path = path.join(docs_dir, "AUDIT_MATRIX.md");
writeFileSync(out_path, lines.join("\n"), "utf8");

console.log(JSON.stringify({
  implemented: ROWS.filter((r) => r.status === "IMPLEMENTED").length,
  phase_2: ROWS.filter((r) => r.status === "PHASE_2").length,
  phase_3: ROWS.filter((r) => r.status === "PHASE_3").length,
  written: out_path,
}, null, 2));
console.error("AUDIT MATRIX: OK");
