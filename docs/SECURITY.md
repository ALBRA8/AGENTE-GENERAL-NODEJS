# SEGURIDAD — albra-seed-node

Firewall default-deny, política, autonomía, HITL, kill switch, fail-closed y redacción.

## 1. ActionFirewall — DEFAULT DENY

Toda acción externa pasa por el firewall (`src/albra_seed/firewall/firewall.ts`)
en orden INVARIANTE:

| Orden | Control | Veredicto |
|---|---|---|
| 1 | Kill switch activo | `DENY (kill_switch_active)` |
| 2 | Cooldown activo por acción | `DENY (cooldown_active)` |
| 3 | Rate limit por organización | `DENY (rate_limited)` |
| 4 | Regla por prioridad descendente | `ALLOW / REQUIRE_HITL / DRY_RUN / DENY` |
| 5 | Sin regla que aplique | `DENY (no_matching_rule)` |

Principios:
- **Sin regla => denegado.** El default es deny, no allow.
- **Rate limit org-scoped**: la ventana es por `org_id` (o actor); una org no
  consume la ventana de otra.
- **Kill switch global**: `KillSwitch.activate(reason)` bloquea TODO antes que
  cualquier regla. `deactivate()` restaura.

## 2. PolicyEngine (RBAC + HITL)

Distinto del firewall: evalúa con `Principal` y permisos.

```
deny explícito  >  allow (con permiso / hitl)  >  default deny
```

- Las acciones internas del loop (`agent.loop.*`) están permitidas por defecto
  para que el birth contract funcione sin reglas manuales; un `deny` explícito
  las bloquea.
- Las acciones externas (`api.execution.run`, `tool.*`) requieren regla
  explícita con el permiso RBAC correspondiente.
- `hitl: true` en una regla allow convierte el veredicto en `REQUIRE_HITL`.

Roles builtin: `admin` (`*`), `reviewer` (execution:read, approval:list,
approval:decide, audit:read), `agent` (execution:run), `auditor`
(audit:read, diagnostics:read). Grants directos por principal también soportados.

## 3. Autonomía ≠ permiso (L0..L5)

`AutonomyMatrix` define el nivel mínimo por (tipo de acción, riesgo):

```
observe L0 · answer L1 · tool_safe L2 · tool_risky L3 · external L3-L5 · delegate L4-L5
```

`AutonomyManager.evaluate()` aplica las DOS compuertas:
- nivel < requerido → **DENY** (autonomía insuficiente)
- nivel OK sin permiso → **REQUIRE_HITL** (requiere humano)
- nivel OK + permiso → **ALLOW**

Un nivel alto de autonomía JAMÁS salta la verificación de permisos.

## 4. HITL (Human-in-the-loop)

`ApprovalEngine` (`src/albra_seed/approvals/engine.ts`):
- `request()` crea y persiste una solicitud pendiente (TTL configurable).
- `decide()` transición `pending → approved/rejected` (re-decidir => error
  `validation_error`, que la API mapea a `409 already_decided`).
- `wait()` Promise nativa que se resuelve al decidir (timeout =>
  `approval_wait_timeout`).
- Expiración: lecturas posteriores marcan `expired`.
- Store: `InMemoryApprovalStore` (default) o `SQLiteApprovalStore` (durable,
  con `schema_version` en tabla meta; rechaza versiones futuras).
- API: `GET /api/v1/approvals/pending` (`{storage_scope, approvals}`) y
  `POST /api/v1/approvals/:id/decision` con permisos `approval:list` /
  `approval:decide`.

## 5. Fail-closed (safe-by-default)

| Situación | Comportamiento |
|---|---|
| Sin componente `authenticator` | endpoints autenticados => `503 service_unavailable` |
| `NoopAuthenticator` (jamás autentica) | idem 503 |
| Autenticador dev en producción (`APP_ENV=production`, `RENDER`, `DYNO`) | idem 503 |
| `ALBRA_DEV_TOKEN` por defecto en producción | error duro de configuración |
| SQLite configurable falla al iniciar | `startup()` falla (sin fallback silencioso) |
| Bearer ausente / inválido | `401 unauthorized` / `401 invalid_token` |
| Sin permiso RBAC | `403 unauthorized_scope` |
| Firewall DENY | `403 firewall_denied` |

Comparación de tokens con **timing-safe** (`crypto.timingSafeEqual`) en
`DevTokenAuthenticator`.

## 6. Secretos y redacción

- `SECRET_KEY_PATTERNS` (core/constants.ts): claves con `secret|token|password|
  api_key|authorization|credential|private_key|signature|...` NUNCA se loguean.
- `StructuredLogger` redacta en profundidad en cada línea (objetos y arrays anidados).
- `MemoryRetriever` redacta metadata antes de exponer registros hacia capas superiores.
- `SeedConfig.redacted()` y `albra-node config` muestran secretos como `[REDACTED]`.
- `SecretsManager` (backend env): lee `ALBRA_SECRET_<NAME>`; `masked()` jamás
  devuelve el valor real.

## 7. Auditoría tamper-evident

- `AuditLog` (normal) y `TamperEvidentAuditLog` (hash-chained) son clases
  SEPARADAS, jamás conflacionadas.
- Cadena: `content_hash = sha256(json({seq, ts, content, prev_hash}))`,
  génesis `prev_hash = 000...0`.
- `ChainVerifier.verify_chain()` reporta el PRIMER eslabón roto con
  `expected_hash` vs `actual_hash`.
- Toda ejecución del loop anexa a AMBOS logs (RECORD).
- CLI: `npm run cli -- audit:verify`.

## 8. Recovery con límites duros

- `RecoveryManager` **RECHAZA** registrar estrategias cuyo nombre contenga
  marcadores peligrosos (`rm_rf`, `drop_table`, `wipe`, `kill_process`, ...).
- Clases de error `security` y `unknown` **NUNCA** se auto-recuperan: requieren HITL.
- El reintento (`RetryExecutor`) jamás reintenta errores de seguridad.

## 9. Checklist de producción (no saltar)

1. Autenticador REAL registrado en el runtime (el dev jamás opera en producción:
   los endpoints responden 503 hasta que registres uno externo).
2. `ALBRA_MEMORY_DB` y `ALBRA_APPROVAL_DB_PATH` persistentes en volumen durable.
3. `ALBRA_AUDIT_LOG_PATH` para auditoría JSONL en disco.
4. Firewall/policy con reglas explícitas default-deny (el bootstrap dev `*`
   es SOLO para desarrollo local).
5. Secretos fuertes; jamás commitear `.env`.
