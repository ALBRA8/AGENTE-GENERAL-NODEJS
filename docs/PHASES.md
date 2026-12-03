# PHASES — Roadmap del gemelo Node

Estado honesto por fase. La matriz completa auto-generada está en
[AUDIT_MATRIX.md](AUDIT_MATRIX.md) (`npm run audit:matrix`).

## ✅ Fase 1 — Núcleo operativo vivo (IMPLEMENTED)

La semilla nace (`npm run birth` PASS en CORE_ONLY):

- core inmutable + config (loader .env, validador, manager)
- context (AsyncLocalStorage = contextvars) + contracts (Zod)
- providers: Mock ineliminable + registry + router fallback + OpenAI-compatible
  perezosos (OpenAI/Anthropic/Groq/ZAI/NVIDIA/Ollama via `fetch`)
- evidence (compuerta FACT) + provenance (cadenas verificables)
- memory: in-memory + **node:sqlite org-scoped** (org_id primera clave,
  migración aditiva legacy), retriever con redacción, lifecycle
- audit: log normal + **cadena tamper-evident** + ChainVerifier
- firewall default-deny (kill switch, cooldown, rate limit por org)
- policy (deny > allow+RBAC/hitl > deny) + autonomy L0..L5
- approvals HITL: engine + wait() nativo + **store SQLite con schema_version**
- execution: trace 10 fases + idempotencia (org, conversation, event) + runner
- resilience: timeout/retry/circuit-breaker/fallback/degradación
- recovery (rechaza estrategias peligrosas; SECURITY/UNKNOWN jamás auto-recupera)
- doctor (10 checks con sondeo real) + observability (logger con redacción,
  metrics, health, readiness, tracer)
- API **node:http puro** con envelope D-013 y fail-closed 503
- CLI `albra-node` (health/doctor/birth/capabilities/tools/config/audit/run)
- Verificación: **parity 79/79 ADN**, **contamination clean**, **clean-room 7/7**,
  **171 tests Vitest**

## 🚧 Fase 2 — Motor de ejecución + Bridge CRM (el sketch del dispatch)

### 2.1 Bridge CRM (`src/albra_specialization/crm/`) — ✅ IMPLEMENTADO

Espejo Node de `albra_specialization/crm/bridge.py`. Pipeline COMPLETO sobre
la semilla, en `POST /crm/dispatch` (raíz, igual que el original):

```
POST /crm/dispatch
  1.  503 fail-closed si falta ALBRA_CRM_HMAC_SECRET (o perímetro/memoria;
      en production también sin API del bot — el agente NUNCA responde por HTTP)
  2.  401 Bearer
  3.  401 HMAC timing-safe (raw body capturado ANTES de parsear +
      X-Timestamp ±300s, HMAC_TIMESTAMP_TOLERANCE_SECONDS congelada)
  4.  422 validation_failed — contrato congelado ConversationTurnReceivedSchema
      + errores saneados (máx. 25, sin eco de valores)
  5.  403 tenant_mismatch (X-Org-Id == organization.id; agentId D-014 org:<id>,
      sufijo `#[rol]` del wire CRM normalizado; sin formato -> 422)
  6.  429 rate_limited por organización (+ header Retry-After)
  6b. HITL en vuelo por event_id (202 estable / aprobada continúa / rechazada
      -> no-op limpio dropped)
  6c. Replay del ledger (clave canónica de la semilla org, conversation,
      event_id) — ACK registrado SIN re-ejecutar efectos
  7.  403 unauthorized_scope (RBAC crm:dispatch — default-deny) + firewall
      (403 firewall_denied / no_matching_rule / 202 approval_required)
  9.  Memoria org-scoped (T9) ANTES del ACK (domain crm, agent_id org:<id>)
 10.  ACK 200 {accepted, event_id, approvalRequired:false, execution_id}
      + ejecución ASÍNCRONA vía TurnExecutor
```

Componentes implementados:

- `crm/contracts.ts` — contratos CONGELADOS `ConversationTurnReceivedSchema`
  (espejo campo por campo del dispatch.ts del CRM), `DispatchAckSchema`,
  `ExecutionResultSchema`, catálogo de errores + códigos 409 no-op
  (`dispatch_superado`, `ai_paused`), `CrmDispatchError`, saneador de issues.
- `crm/bridge.ts` — HMAC raw-body timing-safe, tenant D-014, ledger acotado
  FIFO (8192) con `idempotency_key` de la semilla, rate limiter por org,
  RBAC default-deny, firewall, HITL roundtrip con el ApprovalEngine,
  `install_crm_dispatch` / `register_crm_dispatch_route`.
- `crm/turn_executor.ts` — ejecuta el turno (loop de 10 fases vía
  ExecutionRunner, identidad D-014 `org:<org_id>`) y entrega por la API del
  bot: `POST {ALBRA_CRM_BOT_API_URL}/api/bot/messages` con
  `Authorization: Bearer`, `X-Org-Id`, `dispatchId=event_id`,
  `dropIfSuperseded:true`; 409 del contrato = no-op limpio; 5xx/red =
  reintento corto; outcome honesto en memoria + auditoría.
- `crm/serve.ts` + `crm/serve_main.ts` — runtime completo en UN puerto
  (`AGENT_RUNTIME_PORT`, default 3005): seed API + dispatch. En development
  el principal `crm-gateway` (rol revisor) recibe el grant EXPLÍCITO
  `crm:dispatch` (+ `execution:read:any`, HITL); sin grant -> 403.
- `scripts/arrancar-ecosistema.mjs` — boot local multiplataforma: secretos
  dev persistentes en `.logs-ecosistema/`, poll de health, variables
  `BRAIN_DISPATCH_URL` / `BRAIN_HEALTH_URL` para el CRM, `--stop`.

Instalación sin tocar la semilla: hook genérico `register_routes` de
`create_api_server` (equivale al `extra_extensions` del original Python).

Verificación fase 2: 26 tests nuevos (22 pipeline + 4 cross-repo con el
proceso real y secreto compartido); clean-room 7/7; parity 79/79;
contamination clean. Ver [CRM_BRIDGE_PLAN.md](CRM_BRIDGE_PLAN.md).

### 2.2 Motor de ejecución durable (PENDING)

- **Dispatch ledger SQLite**: `prepare_dispatch` / `claim_dispatch` /
  complete / uncertain-outcome (atomicidad entre procesos del mismo host).
- Workflows: `WorkflowGraph` (DAG con NODE/EDGE/CONDITION/INTERRUPT/RETRY/
  FALLBACK, detección de ciclos por Kahn, pause/resume con approval_id).
- Jobs: cola en memoria + `SQLiteJobQueue` + history.
- Scheduler: `OneShotTrigger`, `IntervalTrigger`, `CronTrigger`.
- Skills lifecycle/evolution + Plugins (manifest/loader/validator).
- Approvals: suspended store.
- Reasoning engine + planner + prompt manager (templates).
- Memory: decision_store + consolidación avanzada.

## 🔮 Fase 3 — Integración y ecosistema

- MCP (server/client/registry/validator) — Model Context Protocol.
- A2A 1.0 (card/wire/transport/client/security perimeter cerrado).
- Handoff entre agentes (manager/registry/timeout/evidence).
- Communication router + channel adapters.
- Multimodal (text/voice/image/document adapters).
- Files (handler/extractor/metadata/provenance).
- Memory vector_store (embeddings opcionales).
- Learning/feedback (proposals + stores).
- Dashboard web (fuera de la semilla; UI separada).

## Regla de oro

Cada fase debe dejar el clean-room en PASS y el ADN creciendo con entradas
nuevas verificadas. Ninguna fase puede mentir en la audit matrix.
