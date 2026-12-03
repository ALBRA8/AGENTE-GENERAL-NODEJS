# ARQUITECTURA — albra-seed-node (gemelo Node.js de AGENTE-GENERAL)

Espejo de `docs/ARCHITECTURE.md` de la semilla Python. Componentes de fase 1
IMPLEMENTED; el resto del mapa está en [PHASES.md](PHASES.md).

## 1. Vista por capas

```
┌──────────────────────────────────────────────────────────────────────┐
│                        CAPA DE INTERFACES                            │
│   api (node:http, envelope D-013)      cli (albra-node)    config    │
├──────────────────────────────────────────────────────────────────────┤
│                       CAPA DE EXTENSIBILIDAD                         │
│        tools (registry+executor+dry_run)  skills  capabilities       │
├──────────────────────────────────────────────────────────────────────┤
│                        CAPA DE EJECUCIÓN                             │
│   execution (runner+trace+idempotencia)   resilience                 │
│   (timeout / retry / circuit breaker / fallback / degradation)        │
├──────────────────────────────────────────────────────────────────────┤
│                         CAPA DE SEGURIDAD                            │
│   security (auth+RBAC+secrets)   firewall (default deny)             │
│   policy (engine)  autonomy (L0..L5)  approvals (HITL)  kill switch  │
├──────────────────────────────────────────────────────────────────────┤
│                    CAPA DE MEMORIA Y CONOCIMIENTO                    │
│   memory (MemoryDV org-scoped, node:sqlite)  provenance  evidence    │
├──────────────────────────────────────────────────────────────────────┤
│                          CAPA COGNITIVA                              │
│   context (AsyncLocalStorage)  contracts (Zod)                       │
│   providers (registry + router + Mock + externos perezosos)          │
├──────────────────────────────────────────────────────────────────────┤
│                          CORE (inmutable)                            │
│   types · identity · config · constants · base · errors              │
├──────────────────────────────────────────────────────────────────────┤
│                          RUNTIME                                     │
│   Runtime (lifecycle+slots+birth) · Agent · AgentLoop · AgentState   │
└──────────────────────────────────────────────────────────────────────┘
```

## 2. Loop universal del agente

Implementado en `src/albra_seed/runtime/loop.ts` — 10 fases en orden estricto
(`AGENT_LOOP_PHASES` en core/constants.ts):

```
RECEIVE  →  UNDERSTAND  →  REASON  →  PLAN  →  CHECK_PERMISSIONS
                                                      ↓
RESPOND  ←  RECORD     ←  VALIDATE  ←  OBSERVE  ←  EXECUTE
```

Cada fase:
- Emite un `PhaseEvent` (hooks vía `runtime.add_phase_hook`).
- Tiene timeout duro (`with_timeout`, 30s por defecto).
- Captura input/output/error en un `TraceStep` de la `ExecutionTrace`.

Soporta:
- **Provider calls** — birth contract §6: proveedor registrado directamente >
  `provider_router` > draft no-op (degradación CORE_ONLY).
- **HITL** — `CHECK_PERMISSIONS` con veredicto REQUIRE_HITL crea una
  `ApprovalRequest` y espera con `ApprovalEngine.wait()` (Promise nativa).
- **Denegación** — DENY => auditoría + respuesta `[denied by policy]`.
- **Memoria org-scoped** — RECORD escribe en dominio `session` con el
  `org_id` del RunContext.
- **Auditoría doble** — RECORD anexa a AuditLog (normal) Y a la cadena
  TamperEvidentAuditLog (separadas, jamás conflacionadas).

## 3. Inventario de componentes (fase 1)

| Componente | Módulo | Clases/símbolos clave | Entradas ADN |
|---|---|---|---|
| Core | `core/` | `SeedConfig`, `AgentIdentity`, errores tipados | 10 |
| Config | `config/` | `ConfigManager`, `ConfigValidator`, `load_env_file` | 3 |
| Context | `context/` | `CorrelationTracker`, `ContextManager` | 2 |
| Contracts | `contracts/` | `Contract`, `ContractRegistry` | 3 |
| Providers | `providers/` | `MockProvider`, `ProviderRegistry`, `ProviderRouter`, `OpenAICompatibleProvider` | 4 |
| Evidence | `evidence/` | `EvidenceManager`, `is_fact_eligible` | 1 |
| Provenance | `provenance/` | `ProvenanceChain`, `ProvenanceTracker` | 2 |
| Memory | `memory/` | `MemoryManager`, `MemoryIsolator`, `SQLiteMemoryStore`, `MemoryProvenance`, `MemoryRetriever`, `MemoryLifecycle` | 8 |
| Security | `security/` | `DevTokenAuthenticator`, `NoopAuthenticator`, `has_permission`, `SecretsManager` | 5 |
| Firewall | `firewall/` | `ActionFirewall`, `KillSwitch`, `RateLimiter`, `CooldownManager` | 5 |
| Policy | `policy/` | `PolicyEngine`, `create_rule_set` | 2 |
| Autonomy | `autonomy/` | `AutonomyLevel`, `AutonomyMatrix`, `AutonomyProfile`, `AutonomyManager` | 5 |
| Approvals | `approvals/` | `ApprovalEngine`, `SQLiteApprovalStore`, `create_approval_request` | 5 |
| Execution | `execution/` | `ExecutionTrace`, `IdempotencyManager`, `ExecutionRunner`, `TraceReplay` | 4 |
| Resilience | `resilience/` | `with_timeout`, `RetryExecutor`, `CircuitBreaker`, `run_fallback_chain`, `GracefulDegradation` | 5 |
| Observability | `observability/` | `StructuredLogger`, `MetricsRegistry`, `HealthMonitor`, `ReadinessProbe`, `Tracer` | 5 |
| Audit | `audit/` | `AuditLog`, `TamperEvidentAuditLog`, `ChainVerifier` | 3 |
| Doctor | `doctor/` | `Doctor` (10 checks builtin) | 1 |
| Recovery | `recovery/` | `RecoveryManager`, `ErrorClassifier` | 2 |
| Tools | `tools/` | `ToolRegistry`, `ToolExecutor`, `DryRunExecutor`, `register_infra_tools` | 5 |
| Skills | `skills/` | `SkillRegistry`, `SkillValidator`, `SkillExecutor` | 1 |
| Capabilities | `capabilities/` | `CapabilityRegistry`, `CapabilityResolver` | 1 |
| API | `api/` | `create_api_server`, `start_api_server`, `read_raw_body`, `Router` | 4 |
| CLI | `cli/` | `main` (albra-node) | 1 |
| Runtime | `runtime/` | `Runtime`, `Agent`, `AgentLoop`, `LifecycleManager` | 4 |
| Paridad | `parity/` | `DNA_ENTRIES`, `ParityChecker` | 2 |
| Pureza | `contamination/` | `scan_directory` | 1 |

## 4. Preocupaciones transversales

### 4.1 Correlation IDs

Toda ejecución lleva `execution_id` + `correlation_id` (+ `parent_execution_id`).
Se propagan vía **AsyncLocalStorage** (`context/correlation.ts`, el equivalente
Node de `contextvars`) a memoria, auditoría, tools, providers y hooks.

### 4.2 Default Deny

`ActionFirewall.evaluate(action, {actor, org_id}) -> PolicyDecision`, en orden
invariante:

```
1. kill switch activo   → DENY (kill_switch_active)
2. cooldown activo      → DENY (cooldown_active)
3. rate limit excedido  → DENY (rate_limited)   [ventana fija por org]
4. regla por prioridad  → ALLOW / REQUIRE_HITL / DRY_RUN / DENY
5. sin regla            → DENY (no_matching_rule)
```

### 4.3 Disciplina de evidencia

`EvidenceType ∈ {FACT, INFERENCE, ASSUMPTION, UNKNOWN}`.
- FACT exige `confidence >= 0.9` Y `source_type ∈ {tool, external, verified_provider}`.
- UNKNOWN NUNCA se promueve a FACT (rechazado en `EvidenceManager.promote_to_fact`).
- Toda MemoryRecord nace con `is_fact: false` salvo evidencia elegible
  (`MemoryProvenance` — regla FACT unificada, BLOQ-MEM).

### 4.4 Auditoría tamper-evident (separada de la normal)

- `AuditLog` — JSONL estructurado append-only (observabilidad).
- `TamperEvidentAuditLog` — encadenada (`prev_hash + content_hash`, sha256).
- `ChainVerifier.verify_chain()` → `{valid, broken_at, expected_hash, actual_hash}`.

### 4.5 Autonomía vs permiso

```ts
// Autonomía = lo que el agente PUEDE decidir solo
agent.autonomy_profile.level = 2;            // L2_EXECUTE_SAFE
// Permiso = lo que el agente ESTÁ AUTORIZADO a hacer
agent.permissions = ["tool.echo.execute"];
// Para ejecutar, AMBAS deben cumplirse:
// nivel >= requerido(acción, riesgo) Y permiso presente
// Si falta el permiso con nivel OK => REQUIRE_HITL (jamás bypass).
```

### 4.6 Fail-closed (API)

Sin autenticador real registrado, o con autenticador dev en producción
(`APP_ENV=production` / `RENDER` / `DYNO`), TODOS los endpoints autenticados
responden `503 service_unavailable` — safe-by-default, igual que la semilla Python.

## 5. Flujo de datos

```
Entrada (HTTP / CLI / programática)
    │
    ▼
[Runtime] crea RunContext (execution_id, correlation_id, org_id)
    │
    ▼
[AgentLoop]
    ├── RECEIVE/UNDERSTAND/REASON/PLAN
    ├── CHECK_PERMISSIONS ──ALLOW──▶ EXECUTE
    │                       │
    │              REQUIRE_HITL ──▶ ApprovalEngine.request + wait
    │                       │
    │              DENY ──▶ audit + respuesta denegada
    ├── OBSERVE (métricas)
    ├── VALIDATE (respuesta = INFERENCE, jamás FACT)
    ├── RECORD (memoria org-scoped + auditoría doble)
    ▼
[AgentResponse] con metadata (provider, fases, approval_id...)
```

## 6. Enrutamiento de providers

```
LLM request
    │
    ▼
[ProviderRouter.route()]
    ├── provider directo registrado (primacía del caller)
    ├── preferred explícito → ese provider
    ├── default_provider → ese provider
    ├── externos registrados (por salud)
    └── fallback chain ──▶ [MockProvider] (siempre disponible, CORE_ONLY safe)
```

Todos los proveedores externos son PEREZOSOS: sin API key, el constructor lanza
`ProviderUnavailableError` y el router cae a Mock — jamás bloquean el birth.

## 7. Boundary de especialización

```
src/albra_seed/             ← INMUTABLE (no modificar al especializar)
src/albra_specialization/   ← aquí vive la especialización (fase 2: bridge CRM)
```

Una especialización NO debe reimplementar runtime, memoria, doctor, seguridad,
firewall, audit, evidence, provenance, observability, autonomy, resilience.
Ver [SPECIALIZATION.md](SPECIALIZATION.md).
