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

### 2.2 Motor de ejecución durable (IMPLEMENTADO — tronco durable)

Espejo Node de los paquetes `jobs/`, `scheduler/`, `workflows/` y de la
suspensión HITL durable del original Python. Detalle completo en
[DURABLE_EXECUTION.md](DURABLE_EXECUTION.md).

- **Dispatch ledger SQLite** (`approvals/sqlite_store.ts`): `prepare_dispatch` /
  `claim_dispatch` / `complete_dispatch` / `fail_dispatch` con BEGIN IMMEDIATE
  y UPDATEs condicionales — slot único por `call_id`, binding verificado
  (columna `call_id` añadida a `ApprovalRequest` con migración aditiva para
  bases legacy), outcome `uncertain` deliberadamente NO reintentable
  (atomicidad entre procesos del mismo host).
- **Jobs** (`jobs/`): `Job` + ciclo de vida, `InMemoryJobQueue` FIFO,
  `SQLiteJobQueue` durable (jobs + job_queue_order), `JobHistory` in-memory +
  SQLite append-only, `JobManager` con handlers por tipo, timeout duro,
  backoff exponencial, cancelación y drain.
- **Scheduler** (`scheduler/`): `OneShotTrigger` / `IntervalTrigger` /
  `CronTrigger` (parser mínimo de 5 campos SIN dependencias; dow semántica
  Python 0=lunes..6=domingo), `ScheduledTask`, `Scheduler` universal con
  tick/start/stop; los errores de dispatch jamás rompen el loop.
- **Workflows** (`workflows/`): `WorkflowGraph` (DAG + Kahn + `WorkflowCycleError`
  en build, edges explícitos + dependencias implícitas), `WorkflowState` (7
  estados con pausa HITL), `WorkflowExecutor` (retry/timeout, FALLBACK vía
  sucesor `fallback:`, CONDITION `output_eq`, INTERRUPT HITL + resume),
  `WorkflowEngine` (fachada run/resume con `ExecutionTrace`),
  `WorkflowRegistry` (compilación perezosa).
- **Approvals suspendidos** (`approvals/suspension.ts` + 
  `approvals/suspended_sqlite_store.ts`): binding inmutable con
  `canonical_arguments_sha256` (JSON estricto ordenado), coordinador
  in-process + coordinador SQLite multi-instancia (BEGIN IMMEDIATE, claim
  at-most-once, `wait_for_decision` por polling, outcomes observacionales).

Verificación: +85 tests (27 jobs / 20 scheduler / 21 workflows / 8 ledger /
17 suspensión) — suite total 282 verdes; ADN crecido a 98 entradas
(DNA-080..DNA-098) verificadas 98/98; contaminación clean (104 archivos);
clean-room 7/7.

### 2.3 Skills formales + Plugins + Reasoning + Decisiones + Learning/Feedback (IMPLEMENTADO)

Espejo Node de `skills/` (modelo formal), `plugins/`, `reasoning/`,
`memory/decision_store.py` + `memory/consolidation.py` + `memory/decisions.py`,
`learning/` y `feedback/`. Detalle completo en
[LEARNING_FEEDBACK.md](LEARNING_FEEDBACK.md).

- **Skills formal** (`skills/`): `contract.ts` (SkillContract con schemas
  JSON, permisos, tests, acceptance criteria, timeout, idempotencia),
  `lifecycle.ts` (pending/active/inactive/deprecated/removed con historial
  reproducible y transiciones válidas), `validator.ts` (validación de
  contrato + validación runtime de input por schema),
  `executor.ts` (estado → permisos → validación → timeout duro → traza →
  evidencia → métricas), `registry.ts` (registro contrato+handler, enable/
  disable, upgrade_version, snapshot), `evolution.ts` (SkillMetrics +
  ImprovementProposal + SkillEvolutionManager con compuerta HITL:
  PROPOSED → APPLIED prohibido; apply() nunca toca código de handler).
- **Plugins** (`plugins/`): `manifest.ts` (PluginManifest formal con
  dependencias de plugins/paquetes, entry points y contribuciones),
  `validator.ts` (campos, contribuciones, dependencias resolubles, entry
  points verificables con statSync real), `loader.ts` (descubrimiento por
  directorio de `manifest.json`/`plugin.json`, subdirectorios, placeholders
  en error de parseo), `manager.ts` (register/validate/enable/disable/
  upgrade/health_check/load_from_directory; disable en cascada de
  dependientes; desregistrar con dependientes prohibido).
- **Reasoning** (`reasoning/`): `engine.ts` (base abstracta +
  Decomposition/Plan/Prioritization/ValidationResult), `planner.ts`
  (esqueleto canónico gather_context→analyze→synthesize→respond + orden
  topológico + rotura de ciclos), `prompts.ts` (PromptManager con
  plantillas `$var` estilo string.Template, builtins protegidos),
  `default.ts` (LLM opcional con fallback determinista; parseo best-effort
  de JSON con fences), `templates/*.txt` (3 plantillas genéricas verbatim).
- **Decisiones** (`memory/`): `decisions.ts` (DecisionRecord estructurado,
  round-trip con MemoryRecord conservando id, marcador metadata
  `memory_type=decision`, jamás nace FACT), `decision_store.ts`
  (DecisionMemory adaptador fino sobre MemoryStore con aislamiento T9 —
  cross-org read => null), `consolidation.ts` (ConsolidationPolicy: promueve
  episodic→semantic por confianza; `can_promote_to_fact` compuerta dura
  siempre falsa; FACT se gobierna vía evidencia).
- **Learning** (`learning/`): `types.ts` (LearningProposal prefijo `learn_`,
  4 señales, 6 estados), `store.ts` (InMemory + SQLite node:sqlite con
  update parcial inmutable en proposal_id/created_at), `manager.ts`
  (LearningManager HITL: propose normaliza a PROPOSED limpio; apply() sólo
  marca, jamás auto-modifica; LearningError en transiciones inválidas),
  `proposal.ts` (ProposalGenerator sensor: feedback >= 3 mismo tipo+target,
  outcome negativo por keywords, feedback negativo/mismatch, trazas con
  error; NUNCA persiste).
- **Feedback** (`feedback/`): `types.ts` (FeedbackRecord prefijo `fb_`, 6
  tipos agnósticos: polaridad y origen ortogonales), `store.ts` (InMemory +
  SQLite node:sqlite), `manager.ts` (auto-correlación via AsyncLocalStorage,
  provenance best-effort, link_to_decision, summary con los 6 tipos).

Verificación fase 2.3: **67 tests nuevos** (19 plugins + 16 reasoning +
12 decisiones/consolidación + 20 learning/feedback) — suite total **351
verdes** (29 archivos); ADN crecido a **123 entradas** (DNA-099..DNA-123)
verificadas **123/123**; contaminación clean (127 archivos); clean-room
7/7. Adaptaciones honestas documentadas en código (memory_type en metadata,
warnings de traza sin equivalente Node, store Node más estricto en lectura
cross-org).

## ✅ Fase 3 — Integración y ecosistema (COMPLETA)

La fase 2 quedó COMPLETA (2.1 bridge + 2.2 durable + 2.3 extensibilidad/
razonamiento/aprendizaje). La fase 3 cierra la paridad con el original
Python (`AGENTE-GENERAL`) espejando TODOS los módulos que faltaban:

- **Handoff** (`handoff/`): contract/evidence/manager/registry/timeout —
  handoff entre agentes con expiración, evidencia sellada y auditoría.
- **A2A 1.0** (`a2a/`): los 8 componentes del ADN Python (card/contract/
  adapter/security/transport/server/client/registry) + wire/exposition/
  observers, compuestos sobre HandoffManager real. Rutas HTTP montadas
  (`POST /a2a/v1/` + well-known) e **interop externa probada con un
  agente remoto no-ALBRA por HTTP real** (`tests/a2a/`).
- **MCP** (`mcp/`): protocol/server/client/registry/validator — JSON-RPC
  de capacidades con timeout y llamadas auditadas.
- **Communication** (`communication/`): message/adapter/registry/router —
  canales con TEXT por defecto, ring buffer y sinks tolerantes a fallos.
- **Multimodal** (`multimodal/`): base/text/image/document/voice/registry —
  honestidad de alcance: sin librería externa, decode falla controlado
  (jamás simula éxito).
- **Files** (`files/`): metadata (magic bytes + sha256)/extractor/handler/
  provenance — cadena de provenance de archivos verificable.
- **Audio** (`audio/`): exceptions/schemas/validators/provider — ASR REST
  perezoso + Mock determinista + ruta `POST /api/v1/audio/transcribe`.
- **Providers dedicados** (`providers/`): anthropic_provider, groq_provider,
  fallback, health, message_serialization (prefijo UNTRUSTED), metrics —
  el runtime usa las clases dedicadas cuando hay credenciales.
- **Brechas menores espejadas**: capabilities/matrix+resolver,
  policy/evaluator (default-deny con upgrade DRY_RUN->HITL),
  memory/vector_store (fail-closed), execution/step, provenance/tracker,
  observability/readiness, security/permissions+output_redaction,
  evidence/citation+contract+integrity+store, doctor/checks+builtin_checks
  +matrix+report (matriz de 47 filas verbatim), recovery/audit+classifier
  +strategies, config/settings_store (AES-256-GCM, clave formato Fernet),
  cli/commands (11 comandos + context + render), api/context+schemas+
  routes (8 routers espejo de routes/*.py con RequestContext compartido).

Verificación fase 3: **352 tests nuevos** (handoff 8, mcp 7, communication
7, audio 12 + 18 API, multimodal 6, files 9, providers extras 33 + 8
serialización, a2a 87, capabilities 6, brechas A 31, brechas B 85, CLI 23,
provider settings API 26, interop externa incluida en a2a) — suite total
**703 verdes** (49 archivos); ADN crecido a **174 entradas** (DNA-124..
DNA-174) verificadas **174/174**; contaminación clean (219 archivos);
clean-room 7/7. Desviaciones honestas documentadas en cada módulo
(hash canónico JSON distinto entre runtimes, cifrado AES-256-GCM en vez
de Fernet, exenciones locales de audio espejadas).

Pendiente para otra etapa (decisión del propietario): la especialización
CRM ya construida se congela aquí; **no** se añaden más adiciones de dominio.
Dashboard web: UI separada fuera de la semilla.

## Regla de oro

Cada fase debe dejar el clean-room en PASS y el ADN creciendo con entradas
nuevas verificadas. Ninguna fase puede mentir en la audit matrix.
