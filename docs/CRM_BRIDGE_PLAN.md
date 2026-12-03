# PLAN — Bridge CRM en fase 2 (el sketch de agent-runtime, mapeado a la semilla)

> **ESTADO: IMPLEMENTADO (fase 2.1).** Ver `docs/PHASES.md` y la sección
> "Implementación" al final de este documento.

> Este documento ES el plan del sketch que discutimos: implementar el runtime
> de dispatch del CRM WhatsPower como ESPECIALIZACIÓN del gemelo Node — igual
> que `albra_specialization/crm/bridge.py` vive sobre `albra_seed` en el
> original Python.

## Por qué el sketch pertenece a la fase 2

El sketch original apuntaba a `services/agent-runtime` dentro del monorepo del
CRM (`@whatspower/contracts`, `@whatspower/tenant`, `services/agent-gateway`).
Ese diseño es correcto para el lado CRM, pero el pipeline de seguridad que
describe (fail-closed → bearer → HMAC → contratos → tenant → rate limit →
RBAC → firewall/HITL → idempotencia → memoria org → ACK) es EXACTAMENTE el
gemelo del bridge de especialización. Con la semilla viva (fase 1), cada etapa
del pipeline ya tiene su componente:

| Etapa del sketch | Componente de la semilla que ya existe (fase 1) |
|---|---|
| 503 fail-closed sin secretos | patrón fail-closed de la API + `SeedConfig` |
| 401 Bearer | `DevTokenAuthenticator` / `Authenticator` (timing-safe) |
| 401 HMAC-SHA256(rawBody + ts) ±300s | `api/http_utils.read_raw_body` (bytes crudos) + `crypto.createHmac` + `timingSafeEqual` + `HMAC_TIMESTAMP_TOLERANCE_SECONDS=300` congelada en constants |
| 422 validación Zod | `Contract` + `ContractRegistry` (schemas congelados a añadir) |
| 403 tenant_mismatch (D-014) | `MemoryIsolator.validate_identity` (`org:<X>` vs org_id) |
| 429 rate_limited por org | `RateLimiter` ventana fija por `org_id` (ya en el firewall) |
| 403 unauthorized_scope `crm:dispatch` | `PolicyEngine` + `has_permission` (grant explícito, default deny) |
| 403 firewall_denied / 202 approval_required | `ActionFirewall.evaluate` + `ApprovalEngine` |
| Idempotencia (org, conversation, event) | `IdempotencyManager` + `idempotency_key` (misma clave canónica) |
| Memoria org-scoped ANTES del ACK | `MemoryManager` con `org_id` primera clave + SQLite |
| ACK 200 + ejecución async del turno | `AgentLoop` (10 fases) + `start_api_server` |
| `GET /api/v1/approvals/pending` `{storage_scope, approvals}` | YA EXISTE en fase 1 |
| `POST /api/v1/approvals/:id/decision` | YA EXISTE en fase 1 |
| `GET /api/v1/execution/:id` (`EXECUTION_RESULT`) | YA EXISTE en fase 1 |

## Qué se añade en fase 2 (sin tocar la semilla)

```
src/albra_specialization/
└── crm/
    ├── bridge.ts          # router builder + modelos de wire + HMAC +
    │                      # tenant checks + ledger org + rate limiter org +
    │                      # install_crm_dispatch(server, ctx)
    ├── contracts.ts       # CONVERSATION_TURN_RECEIVED / DISPATCH_ACK /
    │                      # EXECUTION_RESULT (congelados; espejo de
    │                      # packages/contracts/src/dispatch.ts del CRM)
    └── turn_executor.ts   # consume el turno: profile/KB + live state +
                           # LLM + entrega con dispatchId + dropIfSuperseded
```

Reglas del bridge (idénticas al original):

1. El agente NUNCA responde por la respuesta HTTP — responde por la API del
   bot del CRM (`POST /api/bot/messages` con `Authorization: Bearer <BOT_API_KEY>`
   y `X-Org-Id`).
2. `dispatchId: event.event_id` y `dropIfSuperseded: true`; `409 dispatch_superado`
   y `409 ai_paused` se tratan como no-ops limpios.
3. Nunca duplica la UI del CRM, ni la autenticación de usuario, ni el puente QR,
   ni los transports de canal.
4. Sin `ALBRA_CRM_HMAC_SECRET` el endpoint responde 503 y NUNCA procesa nada.
5. `render/serve` de desarrollo instala el bridge y otorga `crm:dispatch` al rol
   revisor — sin grant explícito, 403 `unauthorized_scope` (default-deny).

## Boot local estilo Windows (scripts/arrancar-ecosistema.mjs)

Cuando el bridge exista, el arranque del ecosistema:

1. Levanta `src/albra_specialization/crm` en el puerto `3005`
   (`AGENT_RUNTIME_PORT`) via `node --experimental-strip-types`.
2. Reutiliza/persiste secretos dev en `.logs-ecosistema/`.
3. Pasa `BRAIN_DISPATCH_URL` y `BRAIN_HEALTH_URL` al CRM en modo local.
4. Poll de `/api/v1/health` y registro del puerto 3005 en la limpieza de `--stop`.

## Verificación de fase 2 (a añadir)

- Tests de integración del pipeline completo: 503, 401 inválido/expirado,
  403 tenant_mismatch, 429, replay idempotente, HITL 202 + roundtrip,
  HMAC adulterado → 401 tipado.
- Test cross-repo contra el gateway real del CRM (spawn del servidor real con
  secreto compartido) — espejo de `cerebro-real.test.ts`.
- `corepack pnpm -r typecheck/test/build` en el lado CRM quedan verdes con el
  semilla desplegada.

---

## Implementación (fase 2.1 — entregada)

Archivos (la semilla queda intacta salvo el hook genérico):

```
src/albra_specialization/
├── index.ts                 # exporta la especialización completa
├── layer.ts                 # marcador de fase
└── crm/
    ├── contracts.ts         # contratos CONGELADOS (espejo dispatch.ts del CRM):
    │                        # ConversationTurnReceivedSchema / DispatchAckSchema /
    │                        # ExecutionResultSchema + catálogo de errores + 409 no-op
    ├── bridge.ts            # POST /crm/dispatch: HMAC raw body timing-safe ±300s,
    │                        # tenant D-014, rate limit por org, RBAC crm:dispatch
    │                        # default-deny, firewall, HITL roundtrip, ledger acotado
    │                        # (idempotency_key de la semilla), memoria T9 antes del ACK,
    │                        # install_crm_dispatch / register_crm_dispatch_route
    ├── turn_executor.ts     # loop 10 fases (identidad org:<id>) + entrega por la
    │                        # API del bot (dispatchId, dropIfSuperseded; 409 = no-op
    │                        # limpio; 5xx/red = reintento; outcome en memoria+auditoría)
    ├── serve_main.ts        # boot incrustable (birth + grant dev + puerto 3005)
    └── serve.ts             # ejecutable fino
scripts/arrancar-ecosistema.mjs  # boot local multiplataforma + --stop + BRAIN_*_URL
```

Único cambio de semilla: `create_api_server(..., { register_routes })` — hook
genérico de extensión (equivale al `extra_extensions` de `create_app` Python).
Además `Contract` acepta esquemas Zod con `default()` (Input != Output) y
`DevTokenAuthenticator` propaga los grants directos del principal — dos
correcciones de tipografía/omisión, sin cambiar comportamiento.

Entorno del puente:

| Variable | Significado |
|---|---|
| `ALBRA_CRM_HMAC_SECRET` | secreto compartido con el gateway (sin él: 503) |
| `ALBRA_CRM_BOT_API_URL` / `ALBRA_CRM_BOT_API_KEY` | API del bot para ENTREGAR (obligatoria en production) |
| `ALBRA_CRM_DISPATCH_RATE_PER_MINUTE` | límite por organización (default 240) |
| `AGENT_RUNTIME_PORT` | puerto del runtime completo (default 3005) |

Pipeline final (orden invariante, fail-closed en cada paso):

```
503 config -> 401 bearer -> 401 HMAC(rawBody+ts) -> 422 contrato ->
403 tenant_mismatch (X-Org-Id + D-014) -> 429 rate por org ->
6b HITL en vuelo -> 6c replay del ledger -> 7 RBAC + firewall
(403 / 202 approval_required) -> 9 memoria T9 -> 10 ACK + ejecución async
```

Notas de diseño diferidas del original Python (documentadas, todas a favor de
la seguridad/observabilidad):

1. El ACK añade `execution_id` (el CRM consulta EXECUTION_RESULT sin
   adivinar ids); el replay añade `replay: true`.
2. El replay del ledger se consulta ANTES de RBAC/firewall: un replay ya
   pasó bearer+HMAC+contrato+tenant+rate, y su ACK es terminal (nunca
   crea una segunda aprobación HITL).
3. El 202 crea una solicitud REAL en el ApprovalEngine (el original solo
   señalaba 202): habilita el roundtrip probado — aprobar y re-despachar el
   MISMO event_id ejecuta; rechazar deja un no-op limpio `dropped`.
4. El sufijo `#[rol]` del `organization.agentId` del wire CRM se normaliza a
   `org:<id>` (formato D-014 del aislador Node); el agentId crudo queda en el
   contenido de memoria.

Verificación: 22 tests de pipeline + 4 cross-repo (proceso real, secreto
compartido, bot falsa, SIGTERM limpio). Suite total 197 tests verdes;
clean-room 7/7; parity 79/79; contamination clean.
