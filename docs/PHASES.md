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

## 🔜 Fase 2 — Motor de ejecución + Bridge CRM (el sketch del dispatch)

### 2.1 Bridge CRM (`src/albra_specialization/crm/`) — el pipeline del sketch

Espejo Node de `albra_specialization/crm/bridge.py`. Pipeline COMPLETO sobre
la semilla:

```
POST /crm/dispatch
  1. 503 fail-closed si faltan secretos (ALBRA_CRM_HMAC_SECRET)
  2. 401 Bearer
  3. 401 HMAC timing-safe (raw body capturado ANTES de parsear +
     X-Timestamp ±300s)  →  api/http_utils.read_raw_body ya está listo
  4. 422 validación Zod del contrato CONVERSATION_TURN_RECEIVED
  5. 403 tenant_mismatch (X-Org-Id == organization.id; agentId empieza org:<id>)
  6. 429 rate_limited por organización (RateLimiter ya existe)
  7. 403 unauthorized_scope (RBAC crm:dispatch — default deny)
  8. ActionFirewall verdict (403 firewall_denied / 202 approval_required)
  9. Idempotencia (org_id, conversation_id, event_id) — IdempotencyManager ya existe
 10. Escritura de memoria org-scoped con org_id como primera clave — ya existe
 11. ACK 200 {accepted, event_id, approvalRequired:false} + ejecución async del turno
```

Contratos congelados a añadir en `contracts/schemas.ts`:
`CONVERSATION_TURN_RECEIVED`, `DISPATCH_ACK`, `EXECUTION_RESULT`,
`CONTEXT_HEADER_NAMES`, `API_ERROR_ENVELOPE`.

Endpoints companion: `GET /api/v1/approvals/pending`,
`POST /api/v1/approvals/:id/decision` (ya existen en fase 1),
`GET /api/v1/execution/:id` (ya existe).

Regla del bridge: el agente NUNCA responde por la respuesta HTTP; responde por
la API del bot del destino. `409 dispatch_superado` y `409 ai_paused` se tratan
como no-ops limpios.

### 2.2 Motor de ejecución durable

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
