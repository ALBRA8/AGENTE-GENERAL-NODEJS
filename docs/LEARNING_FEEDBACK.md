# LEARNING & FEEDBACK — extensibilidad, razonamiento y aprendizaje (fase 2.3)

> Espejo Node del modelo formal de `skills/`, de `plugins/`, de `reasoning/`,
> de la memoria de decisiones (`memory/decision_store.py`,
> `memory/decisions.py`, `memory/consolidation.py`) y de los paquetes
> `learning/` y `feedback/` del original Python. Cada módulo cita su fuente.
> Regla de oro: el ADN creció con entradas verificadas (DNA-099..DNA-123).

## 1. Skills — modelo formal (`src/albra_seed/skills/`)

| Módulo Python | Módulo Node | Contenido |
|---|---|---|
| `skills/contract.py` | `skills/contract.ts` | `SkillContract` — schemas JSON in/out, permisos, dependencies (tools), tests, acceptance_criteria, max_duration_seconds (default 120), is_idempotent; `requires_permissions()` / `requires_tools()`; `with_updates` (espejo de `model_copy(update=...)`) |
| `skills/lifecycle.py` | `skills/lifecycle.ts` | `SkillLifecycle` — estados pending/active/inactive/deprecated/removed, `_VALID_TRANSITIONS` fijos (removed terminal), `upgrade_version` con evento en historial; `InvalidTransitionError` |
| `skills/validator.py` | `skills/validator.ts` | `SkillValidator` — shape de schemas (`type: object` si se declara), permisos obligatorios en high/critical, dependencias contra tool ids conocidos, warnings por tests/acceptance vacíos; `validate_input` runtime con chequeo de tipos JSON |
| `skills/executor.py` | `skills/executor.ts` | `SkillExecutor` — orden fijo: estado ACTIVE → permisos (missing reportados) → validación de input → timeout duro → traza en `output._trace` + `RunContext.outputs["skill_traces"]` → evidencia fire-and-forget → métricas best-effort al evolution manager; errores tipados (`SkillNotActiveError`, `SkillPermissionDeniedError`, `SkillTimeoutError`) |
| `skills/registry.py` | `skills/registry.ts` | `SkillRegistry` — registro (contract + handler), resolución por name **o** skill_id, list/list_enabled/is_enabled, enable/disable, `upgrade_version` (bump + evento lifecycle), `execute`, `snapshot()` |
| `skills/evolution.py` | `skills/evolution.ts` | `SkillMetrics` (promedio rodante incremental), `ImprovementProposal` (prefijo `skillprop_`), `SkillEvolutionManager` — PROPOSED → REVIEW_REQUIRED → APPROVED → APPLIED; **apply() NO modifica código**: si hay `proposed_version`, delega en `registry.upgrade_version()` (bump + evento); PROPOSED→APPLIED lanzaría `SkillEvolutionError` (compuerta HITL); `supersede`; snapshot profundo de métricas en la propuesta |

Notas honestas de plataforma:

- El `asyncio.wait_for` Python cancela la tarea. Node NO cancela promesas: el
  timeout usa `Promise.race` y el timer se limpia en `finally`; el handler
  perdedor queda huérfano pero el resultado del executor es determinista.
- El sink de evidencia es fire-and-forget (`void ... .catch(() => {})`),
  equivalente al `create_task` + try/except del original.
- La fase 1 tenía un modelo compacto (`SkillContext`/`run`) para satisfacer el
  ADN mínimo; el tramo 2.3 lo reemplaza por el modelo formal completo y
  actualiza sus consumidores (runtime, doctor, index, tests).

## 2. Plugins (`src/albra_seed/plugins/`)

| Módulo Python | Módulo Node | Contenido |
|---|---|---|
| `plugins/manifest.py` | `plugins/manifest.ts` | `PluginManifest` — name/version obligatorios, author/license/homepage/min_seed_version, `depends_on_plugins` / `depends_on_packages`, 4 entry points + health_check_entrypoint, 5 listas de contribuciones (tools/skills/providers/interfaces/capabilities), `contributes_anything()`, `to_summary()` |
| `plugins/validator.py` | `plugins/validator.ts` | `PluginValidator` — campos poblados, contribución no vacía, dependencias de plugins contra el set instalado, paquetes resolubles (`process.getBuiltinModule` + `createRequire().resolve`), entry points verificados con `statSync` real (ruta `.js/.mjs/.cjs` con sufijo opcional `:export`), risk_level != unknown |
| `plugins/loader.py` | `plugins/loader.ts` | `PluginLoader` — descubre `manifest.json` / `plugin.json` en raíz y subdirectorios (salta `__*`), `DiscoveredPlugin`/`LoaderResult` con errores por archivo, placeholders `0.0.0-error` en parseo/validación fallida, `load_entrypoint` (import dinámico best-effort) |
| `plugins/manager.py` | `plugins/manager.ts` | `PluginManager` — register (valida antes de activar; inválido queda registrado con `health=invalid`), unregister con protección de dependientes, enable exige dependencias habilitadas, disable deshabilita dependientes en cascada, `upgrade` re-valida, `health_check` via entrypoint (healthy/degraded/error/not_configured/disabled), `load_from_directory` |

Los plugins NO modifican el núcleo: declaran contribuciones que otros
subsistemas (ToolRegistry, SkillRegistry, ...) recogen. Igual que el original,
el manager no los enchufa solo — la especialización decide el cableado.

## 3. Reasoning (`src/albra_seed/reasoning/`)

| Módulo Python | Módulo Node | Contenido |
|---|---|---|
| `reasoning/engine.py` | `reasoning/engine.ts` | `ReasoningEngine` abstracta (decompose/plan/prioritize/validate) + `DecomposedStep` / `Decomposition` / `PlanStep` / `Plan` / `PriorityItem` / `Prioritization` / `ValidationResult` con fábricas `new_*` |
| `reasoning/planner.py` | `reasoning/planner.ts` | `Planner` — `CANONICAL_PLAN_SKELETON` (gather_context → analyze → synthesize → respond), pasos extra con dependencia `synthesize` por defecto, orden topológico estable y rotura de ciclos por `order` declarado (el plan SIEMPRE es finito) |
| `reasoning/prompts.py` | `reasoning/prompts.ts` | `PromptManager` — carga los 3 builtins de `templates/`, `register` con builtin protegido (override explícito), `render` con sustitución `$var` / `${var}` estilo `string.Template.safe_substitute` (ausentes quedan tal cual, `$$` → `$`) |
| `reasoning/default.py` | `reasoning/default.ts` | `DefaultReasoningEngine` — sin provider usa el esqueleto por reglas (CORE_ONLY); con provider renderiza `task_decomposition` y parsea JSON (con fences) de forma best-effort; error del proveedor jamás mata el razonamiento; `prioritize` por peso descendente con tiebreak por id; `validate` estructural genérico |

Cero conocimiento de dominio: las capas de especialización registran motores
de razonamiento propios si necesitan comportamiento más rico.

## 4. Decisiones + consolidación (`src/albra_seed/memory/`)

| Módulo Python | Módulo Node | Contenido |
|---|---|---|
| `memory/decisions.py` | `memory/decisions.ts` | `DecisionRecord` — objective/options_considered/decision_taken/reasoning/evidence_ids/outcome/feedback_ids/confidence; `decision_to_memory_record` (payload en `metadata`, marcador `memory_type=decision`, `content` = decision_taken, jamás FACT) y `decision_from_memory_record` (TypeError defensivo si no es DECISION) |
| `memory/decision_store.py` | `memory/decision_store.ts` | `DecisionMemory` — adaptador fino sobre el mismo MemoryStore del MemoryManager; `record_decision` (+ provenance best-effort via ProvenanceTracker), `get_decision`, `list_decisions` (filtra DECISION y salta malformados), `link_outcome` (read → mutar payload → bump revisión en metadata → write back) |
| `memory/consolidation.py` | `memory/consolidation.ts` | `ConsolidationPolicy` — promueve episodic→semantic con confidence_threshold (0.7), min_access_count, require_evidence; **`can_promote_to_fact` es compuerta dura siempre falsa**; `consolidate` muta el eje en `metadata["memory_type"]` y sube `revision`, is_fact queda intacto |

Adaptaciones honestas al modelo Node (documentadas en código):

- El MemoryRecord Node no tiene columna `memory_type` ni `version`: el eje
  episodic/semantic/decision y la revisión viven en `metadata`.
- El MemoryStore Node es más estricto en lectura cross-org (lanza
  `PermissionDeniedError`); `DecisionMemory` lo traduce a `null` para
  conservar la semántica espejo (registro de otra org => no existe).
- T9: las APIs del adaptador llevan `org_id` explícito (el original Python
  antecede al aislamiento por organización).

## 5. Learning (`src/albra_seed/learning/`)

| Módulo Python | Módulo Node | Contenido |
|---|---|---|
| `learning/types.py` | `learning/types.ts` | `LearningSignal` (feedback/outcome/decision/experience), `ProposalStatus` (proposed/review_required/approved/rejected/applied/superseded), `LEARNING_TARGET_COMPONENTS` (skill/memory/policy/tool/prompt/other), `LearningProposal` prefijo `learn_`, `new_learning_proposal` + copia profunda |
| `learning/store.py` | `learning/store.ts` | `LearningStore` + `InMemoryLearningStore` (upsert, query con sort created_at DESC, `update` parcial que jamás muta proposal_id/created_at) + `SQLiteLearningStore` (node:sqlite síncrono via `process.getBuiltinModule`, `full_json` canónico + índices agent/status/target/corr) |
| `learning/manager.py` | `learning/manager.ts` | `LearningManager` — `propose` normaliza a PROPOSED limpio (ningún pre-aprobado se cuela) + auto-correlación desde AsyncLocalStorage + provenance best-effort; `request_review` / `approve` (idempotente re-aprobación) / `reject` (bloqueado en APPLIED/SUPERSEDED) / `apply` (**compuerta HITL: LearningError si no APPROVED; sólo marca, jamás auto-modifica**) / `supersede`; `pending_review` / `approved_pending_apply` |
| `learning/proposal.py` | `learning/proposal.ts` | `ProposalGenerator` — sensor que NUNCA persiste: `from_feedback` (>= 3 feedback mismo tipo+target_component, grupo dominante con tie-break por orden de aparición), `from_decision_outcome` (keyword negativa en outcome, feedback negative/correction, expected != actual; target skill/policy según evidencia), `from_execution_trace` (errores de pasos → target tool) |

El pipeline completo: observación → `ProposalGenerator` (inerte) →
`LearningManager.propose` → revisión/aprobación humana → `apply` que SÓLO
marca. El cambio real lo aplica externamente un humano/dev.

## 6. Feedback (`src/albra_seed/feedback/`)

| Módulo Python | Módulo Node | Contenido |
|---|---|---|
| `feedback/types.py` | `feedback/types.ts` | `FeedbackType` — 6 valores agnósticos con polaridad (positive/negative/correction) y origen (human_feedback/system_feedback/automated_evaluation) ortogonales; `FeedbackRecord` prefijo `fb_` con expected/actual, evidence_ids, provenance_id, decision_id, skill_id |
| `feedback/store.py` | `feedback/store.ts` | `FeedbackStore` + `InMemoryFeedbackStore` + `SQLiteFeedbackStore` (node:sqlite, `full_json` + expected_json/actual_json, índices agent/exec/type/corr); append-mostly con upsert |
| `feedback/manager.py` | `feedback/manager.ts` | `FeedbackManager` — `record` con auto-correlación desde el frame de AsyncLocalStorage (mismo patrón que AuditLog), provenance best-effort, `query` por agent/execution/type, `link_to_decision` (upsert canónico), `summary` con los 6 tipos presentes |

Los tres espacios son independientes y complementarios:
`evidence` = lo que sabemos · `audit` = lo que pasó · `feedback` = qué tan
bueno fue el outcome · `decision` = qué elegimos y por qué · `learning` =
qué cambiar la próxima vez. Los ids (`ev_` / `aud_` / `fb_` / `dec_` /
`learn_` / `skillprop_`) jamás colisionan entre tiendas.

## 7. Verificación de la fase 2.3

- **67 tests nuevos**: 19 plugins, 16 reasoning, 12 decisiones/consolidación,
  20 learning/feedback (`tests/unit/test_plugins.test.ts`,
  `test_reasoning.test.ts`, `test_memory_decisions.test.ts`,
  `test_learning_feedback.test.ts`).
- Suite total: **351 tests verdes en 29 archivos**.
- ADN: DNA-099..DNA-123 añadidos y verificados (**123/123**).
- Contaminación: clean (127 archivos) — la semilla sigue libre de dominio.
- Clean-room: **PASS (7/7 required)**.
