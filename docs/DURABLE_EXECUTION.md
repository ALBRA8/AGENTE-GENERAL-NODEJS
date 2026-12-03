# DURABLE EXECUTION — motor de ejecución durable (fase 2.2)

> Espejo Node de los paquetes `jobs/`, `scheduler/`, `workflows/` y de la
> suspensión HITL durable del original Python. Cada módulo cita su fuente.
> Regla de oro: el ADN creció con entradas verificadas (DNA-080..DNA-098).

## 1. Jobs (`src/albra_seed/jobs/`)

| Módulo Python | Módulo Node | Contenido |
|---|---|---|
| `jobs/job.py` | `jobs/job.ts` | `Job` + `JobStatus` (pending/running/succeeded/failed/cancelled/timeout), helpers de ciclo de vida, `to_dict`/`from_dict` |
| `jobs/queue.py` | `jobs/queue.ts` | interfaz `JobQueue` (enqueue/dequeue/peek/update/get/list/remove/count_pending) + `InMemoryJobQueue` FIFO |
| `jobs/sqlite_queue.py` | `jobs/sqlite_queue.ts` | `SQLiteJobQueue` — dos tablas: `jobs` (estado completo JSON) + `job_queue_order` (FIFO por `seq` AUTOINCREMENT); `dequeue` borra la entrada de orden y DEJA la fila de jobs |
| `jobs/history.py` | `jobs/history.ts` | `JobHistory` append-only de terminales + `InMemoryJobHistory` + `SQLiteJobHistory` |
| `jobs/manager.py` | `jobs/manager.ts` | `JobManager`: handlers por `job.type`, timeout duro (`with_timeout` de resilience), reintentos con backoff exponencial acotado, cancelación, drain (`run_until_empty`) |

Notas honestas de plataforma:

- Python interrumpe el job en vuelo con `asyncio.Task.cancel()`. Node NO
  cancela promesas: la cancelación se observa en el próximo límite de
  intento; un handler cooperativo puede consultar `manager.is_cancelled(id)`.
- El timeout usa `TimeoutError` de `resilience/` (code `timeout`), el análogo
  directo de `asyncio.TimeoutError` en el manager Python.

## 2. Scheduler (`src/albra_seed/scheduler/`)

| Módulo Python | Módulo Node | Contenido |
|---|---|---|
| `scheduler/trigger.py` | `scheduler/trigger.ts` | `Trigger` base + `OneShotTrigger` / `IntervalTrigger` / `CronTrigger` |
| `scheduler/task.py` | `scheduler/task.ts` | `ScheduledTask` (trigger + target + payload, `recompute_next_run`, `mark_run`) |
| `scheduler/scheduler.py` | `scheduler/scheduler.ts` | `Scheduler` universal sin dominio: `schedule` / `schedule_recurring` / `schedule_with_trigger` / `tick` / `start` / `stop`; los errores de dispatch jamás rompen el loop |

Semántica cron (documentada, sin sorpresas):

- 5 campos `minuto hora dom mes dow`. Soporta `*`, número, paso (asterisco +
  `/N`) y listas con coma. Rangos `1-5` NO soportados (el original los delega
  a `croniter`; el gemelo no tiene dependencias externas).
- `dow` con semántica Python `weekday() % 7`: **0=lunes .. 6=domingo** (no el
  cron clásico de domingo=0). El mapeo Node es `(getDay() + 6) % 7`.
- La evaluación usa los componentes LOCALES del `Date` dado (el fallback
  Python hereda la tz del datetime recibido); `timezone` queda como metadato.
- Barrido por minuto acotado a 366 días; si no hay match -> `ValidationError`.

## 3. Workflows (`src/albra_seed/workflows/`)

| Módulo Python | Módulo Node | Contenido |
|---|---|---|
| `workflows/step.py` | `workflows/step.ts` | `WorkflowStep` (7 tipos: action/tool/skill/decision/handoff/wait/hitl), `RetryPolicy`, branches, `normalize_step` (el rol de los defaults pydantic) |
| `workflows/graph.py` | `workflows/graph.ts` | `WorkflowGraph` DAG + `from_workflow` (edges explícitos + `dependencies` implícitas) + orden topológico de **Kahn** con `WorkflowCycleError` en build-time + validación de referencias |
| `workflows/state.py` | `workflows/state.ts` | `WorkflowState` (current_node, visited, outputs, paused/hitl_pending/hitl_inputs, 7 estados incl. `awaiting_resume`) |
| `workflows/executor.py` | `workflows/executor.ts` | `WorkflowExecutor`: retry+timeout por step, FALLBACK vía sucesor `fallback:`/`fallback_`, CONDITION (`output_eq` / igualdad plana), INTERRUPT HITL (pausa + resume con input humano) |
| `workflows/engine.py` | `workflows/engine.ts` | `WorkflowEngine` (register/run/resume) integrado con `ExecutionTrace`; devuelve `{state, trace}` |
| `workflows/registry.py` | `workflows/registry.ts` | `WorkflowRegistry` con compilación perezosa de graphs |

Paridad observada (importante): el salto de rama del original recorta
`remaining` DENTRO del loop `for step_id in remaining`. Tanto en Python como
en Node el iterador quedó bound al objeto original, así que el re-slice es un
no-op durante la corrida: los pasos hermanos también se visitan. El contrato
verificado por los tests de ambos repos es el del original: **el target de la
rama ganadora queda visitado**. Documentado en
`tests/unit/test_workflows.test.ts`.

Diferencias honestas de la fachada: `run()`/`resume()` devuelven un objeto
`{ state, trace }` (Node no tiene tuplas); el estado por step en la traza se
deriva de `visited`/`step_outputs` (la traza Node no lleva `status` por step).

## 4. Suspensión HITL durable (`src/albra_seed/approvals/`)

| Módulo Python | Módulo Node | Contenido |
|---|---|---|
| `approvals/suspension.py` | `approvals/suspension.ts` | `SuspendedExecution` (binding inmutable), `canonical_arguments_sha256` (JSON con claves ordenadas recursivamente, estricto: rechaza NaN/Infinity), `SuspendedExecutionCoordinator` in-process (register/get/decide/claim_resume) |
| `approvals/suspended_sqlite_store.py` | `approvals/suspended_sqlite_store.ts` | `SQLiteSuspendedExecutionCoordinator` — tablas `hitl_suspended_executions` + `hitl_dispatch_outcomes`, BEGIN IMMEDIATE + UPDATEs condicionales, `wait_for_decision` por polling (observa decisiones de OTROS workers), outcomes de dispatch observacionales |

Garantías (idénticas al original):

1. El store NO persiste credenciales ni argumentos crudos: sólo el digest
   SHA-256 de los argumentos canónicos.
2. Un claim se commitea ANTES del dispatch y jamás se reclama automáticamente:
   **at-most-once** de intentos de dispatch (no exactamente-once de efectos).
3. Un outcome `uncertain`/`unknown` se OBSERVA para operadores; nunca dispara
   reintentos automáticos.
4. `:memory:` está prohibido para el coordinador durable (exige archivo).
5. Versiones de esquema desconocidas fallan cerradas.
6. `decide` exige principal autenticado + autorización upstream (el módulo no
   expone HTTP ni autentica llamadores).

Divergencias documentadas (todas a favor de la consistencia del gemelo):

- `schema_version` usa una tabla meta (`hitl_meta`) en lugar de
  `PRAGMA user_version` — misma garantía, convención común de los stores Node.
- Python devuelve `datetime` aware; Node devuelve ISO 8601 strings.

## 5. Ledger de dispatch (`approval_dispatch`)

En `SQLiteApprovalStore` (espejo exacto de `approvals/sqlite_store.py` del
original): `prepare_dispatch(approval_id, call_id)` — slot único, sólo para
aprobaciones `approved`, con validación de binding por `call_id` (columna
nueva en `approvals`, migración aditiva para bases legacy verificada en
tests) —, `claim_dispatch(call_id, claim_token)` (one-shot), 
`complete_dispatch(call_id, claim_token, result)` (sólo con el token vigente)
y `fail_dispatch(call_id, claim_token, error)` que marca `uncertain`:
**deliberadamente no reintentable**. El contrato `ApprovalRequest` ganó el
campo opcional `call_id` (aditivo, espejo del modelo Python).

## 6. Verificación

- Tests nuevos: `test_jobs.test.ts` (27), `test_scheduler.test.ts` (20),
  `test_workflows.test.ts` (21), `test_dispatch_ledger.test.ts` (8),
  `test_suspension.test.ts` (17) — suite total 282 verdes.
- ADN: DNA-080..DNA-098 añadidos y verificados (98/98).
- Contaminación: los 16 módulos nuevos son domain-neutral (104 archivos, 0
  hallazgos).
- Clean-room 7/7.
