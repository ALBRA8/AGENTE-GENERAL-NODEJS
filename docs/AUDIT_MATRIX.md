# AUDIT MATRIX — albra-seed-node (fase 1)

> Generado por `npm run audit:matrix`. Estado HONESTO por componente.

| Componente | Pilar | Estado | Notas |
|---|---|---|---|
| core (types/identity/config/constants/base/errors) | Technical Core | IMPLEMENTED | core inmutable + SeedConfig CORE_ONLY |
| config (loader/validator/manager) | Technical Core | IMPLEMENTED | carga .env + validación honesta |
| context (correlation/manager) | Cognitive | IMPLEMENTED | AsyncLocalStorage = contextvars |
| contracts (base/registry/schemas) | Cognitive | IMPLEMENTED | Zod en fronteras |
| providers (mock/registry/router/openai/zai/nvidia/ollama) | Cognitive | IMPLEMENTED | fallback termina en Mock |
| reasoning (engine/planner/prompts/default) | Cognitive | IMPLEMENTED | esqueleto canónico + LLM opcional con fallback; plantillas builtin |
| memory (isolator/inmemory/sqlite/provenance/manager/retriever/lifecycle) | Memory | IMPLEMENTED | org_id primera clave, migración aditiva |
| memory vector_store | Memory | PHASE_3 | embedding store opcional |
| memory decision_store + consolidation | Memory | IMPLEMENTED | DecisionMemory T9 + episodic→semantic; FACT compuerta dura |
| provenance (chain/store) | Memory | IMPLEMENTED | linaje encadenado en RAM |
| evidence (manager) | Memory | IMPLEMENTED | UNKNOWN jamás promueve a FACT |
| security (auth/roles/secrets/audit_acl) | Security | IMPLEMENTED | bearer timing-safe + RBAC |
| firewall (rules/rate_limit/cooldown/kill_switch/firewall) | Security | IMPLEMENTED | DEFAULT DENY en orden invariante |
| policy (rules/engine) | Security | IMPLEMENTED | deny > allow(+permiso/hitl) > deny |
| autonomy (levels/matrix/profile/manager) | Security | IMPLEMENTED | autonomía Y permiso |
| approvals (engine/memory_store/sqlite_store/escalation/evidence) | Security | IMPLEMENTED | HITL con wait() nativo |
| approvals suspension (suspended store) | Security | IMPLEMENTED | coordinador in-process + SQLite multi-instancia |
| execution (trace/idempotency/runner/replay) | Execution | IMPLEMENTED | ledger de idempotencia en RAM |
| execution dispatch ledger durable | Execution | IMPLEMENTED | prepare/claim/complete/fail en SQLite |
| workflows (graph/engine/executor) | Execution | IMPLEMENTED | DAG con HITL interrupt |
| jobs (manager/queue/sqlite_queue/history) | Execution | IMPLEMENTED | colas durable |
| scheduler (triggers/tasks) | Execution | IMPLEMENTED | cron/interval/one-shot |
| resilience (timeout/retry/circuit/fallback/degradation) | Execution | IMPLEMENTED | resilience/index.ts |
| observability (logger/metrics/health/readiness/tracer) | Observability | IMPLEMENTED | redacción de secretos profunda |
| audit (normal/tamper_evident/verifier) | Observability | IMPLEMENTED | dos logs separados jamás conflacionados |
| doctor (checks/report) | Observability | IMPLEMENTED | 10 checks con sondeo real |
| recovery (classifier/strategies/manager) | Observability | IMPLEMENTED | rechaza estrategias peligrosas |
| mcp (server/client/registry) | Integration | PHASE_3 | Model Context Protocol |
| handoff (manager/registry/timeout) | Integration | PHASE_3 | delegación entre agentes |
| communication (router/adapters) | Integration | PHASE_3 | canales de comunicación |
| multimodal (text/voice/image/document) | Integration | PHASE_3 | adaptadores de modalidad |
| files (handler/extractor/metadata) | Integration | PHASE_3 | manejo de archivos |
| a2a (card/wire/transport/security) | Integration | PHASE_3 | agent-to-agent 1.0 |
| tools (contract/registry/executor/dry_run/infra) | Extensibility | IMPLEMENTED | 5 infra tools low-risk |
| skills (contract/registry/validator/executor) | Extensibility | IMPLEMENTED | validación estructural |
| skills lifecycle/evolution | Extensibility | IMPLEMENTED | estados con historial + propuestas HITL (skillprop_) |
| plugins (manager/loader/manifest/validator) | Extensibility | IMPLEMENTED | descubrimiento por directorio + dependencias |
| capabilities (registry/resolver/matrix) | Extensibility | IMPLEMENTED | 7 capacidades semilla |
| api (http_utils/router/server/serve) | Interfaces | IMPLEMENTED | node:http puro, envelope D-013, fail-closed |
| cli (cli/formatter) | Interfaces | IMPLEMENTED | albra-node health/doctor/birth/... |
| crm dispatch bridge (especialización) | Specialization | IMPLEMENTED | pipeline HMAC /crm/dispatch sobre la semilla |
| dashboard (UI web) | Interfaces | PHASE_3 | fuera del alcance del gemelo fase 1 |
| parity (dna/checker) | Verification | IMPLEMENTED | 79 entradas de ADN fase 1 |
| contamination (scanner) | Verification | IMPLEMENTED | pureza de dominio |

**Resumen**: 36 IMPLEMENTED · 0 PHASE_2 · 8 PHASE_3
