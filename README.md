# ALBRA AGENT SEED NODE V1.0

> **ADN universal para el ecosistema de agentes ALBRA — gemelo Node.js de [AGENTE-GENERAL](https://github.com/ALBRA8/AGENTE-GENERAL).**
>
> Este repositorio **NO es un agente especializado**. Es la **semilla**: la infraestructura
> técnica, operativa, cognitiva, de seguridad, memoria, observabilidad, ejecución e
> integración que todo agente ALBRA futuro (legal, ventas, investigación, trading,
> marketing...) hereda al clonar.

---

## ⚠️ Qué NO es

- ❌ No es un agente legal / jurídico
- ❌ No es un agente de ventas / CRM
- ❌ No es un agente de investigación
- ❌ No es un agente de trading
- ❌ No es un agente de marketing / YouTube / KREA
- ❌ No es un agente SECOP / radar

La semilla contiene **cero conocimiento de dominio**. Sólo sabe **CÓMO ser un agente ALBRA**:
cómo pensar, ejecutar, recordar, observar, protegerse, integrarse, delegar, auditar,
recuperarse y recibir especialización — pero **NO** qué hacer profesionalmente.
La pureza se verifica con `npm run contamination` (escáner de dominio sobre `src/albra_seed`).

---

## ✅ Qué es

Una base modular, clonable y especializable con **174 entradas de ADN universal**
(`src/albra_seed/parity/dna.ts`) verificadas por `npm run parity`, organizadas en
pilares + núcleo inmutable:

| Pilar | Componentes |
|---|---|
| **Núcleo Técnico** | `core` (types/identity/config/constants/base/errors), `config` (loader/validator/manager) |
| **Cognitivo** | `context` (AsyncLocalStorage), `contracts` (Zod), `providers` (Mock + router + OpenAI/ZAI/NVIDIA/Ollama perezosos) |
| **Memoria y Conocimiento** | `memory` (MemoryDV org-scoped con node:sqlite), `provenance`, `evidence` |
| **Seguridad** | `security`, `firewall` (default deny), `policy`, `autonomy` (L0..L5), `approvals` (HITL + suspensión durable) |
| **Ejecución** | `execution` (runner/trace/idempotencia), `resilience` (timeout/retry/circuit/fallback), `jobs` (cola durable), `scheduler` (one-shot/interval/cron), `workflows` (DAG + HITL) |
| **Observabilidad** | `observability`, `audit` (normal + tamper-evident), `doctor` (checks + matriz + reporte), `recovery` (clasificador + estrategias + auditoría dual) |
| **Extensibilidad** | `tools`, `skills`, `capabilities` (registry + matrix + resolver) |
| **Integración** | `handoff` (HITL entre agentes), `a2a` (Agent2Agent 1.0 sobre handoff), `mcp` (Model Context Protocol), `communication` (canales), `multimodal` (texto/voz/imagen/documento), `files` (handler/extractor/provenance), `audio` (ASR honesto) |
| **Interfaces** | `api` (node:http puro, rutas espejo de routes/*.py), `cli` (albra-node, 11 comandos espejo) |

Ver [docs/PHASES.md](docs/PHASES.md) para el roadmap (fase 2: motor durable + plugins/reasoning/
**bridge CRM con el pipeline HMAC**; fase 3: MCP/A2A/handoff/communication/multimodal/files/audio
+ providers dedicados + brechas menores — **COMPLETAS**) y
[docs/DURABLE_EXECUTION.md](docs/DURABLE_EXECUTION.md) para el motor de ejecución durable.

---

## 🚀 Quick Start

```bash
git clone https://github.com/ALBRA8/AGENTE-GENERAL-NODEJS.git
cd AGENTE-GENERAL-NODEJS
npm install

npm run birth            # birth contract: la semilla nace sin credenciales
npm run parity           # 174/174 entradas de ADN verificadas
npm run contamination    # pureza de dominio (is_clean=true)
npm test                 # suite Vitest completa (703 tests)
npm run clean-room       # protocolo completo (7 gates)
```

Esperado: `CLEAN-ROOM: PASS (7/7 required)`.

### Agente mínimo (CORE_ONLY — sin credenciales externas)

```ts
import { Agent, Runtime, SeedConfig, create_default_identity } from "./src/albra_seed/index.ts";

const runtime = new Runtime(new SeedConfig());   // CORE_ONLY por defecto
await runtime.startup();
const agent = new Agent(create_default_identity("mi-agente"), runtime);
const response = await agent.run("hola");
console.log(response.content);                   // "[mock] hola"
await runtime.shutdown();
```

### Servidor API (node:http puro)

```bash
npm run dev          # http://127.0.0.1:8000 (ALBRA_PORT para cambiar)
```

Endpoints:
- `GET /api/v1/health` — snapshot público de salud
- `GET /api/v1/readiness` — booleano de readiness
- `GET /api/v1/agent/info` — manifiesto del agente
- `GET /api/v1/agent/capabilities` — capacidades declaradas
- `POST /api/v1/execution` — ejecuta un agente; exige Bearer + `execution:run` + regla de política + firewall; HITL => `202`
- `GET /api/v1/execution/{id}` — traza owner-scoped; exige `execution:read`
- `GET /api/v1/approvals/pending` — cola HITL (`{storage_scope, approvals}`); exige `approval:list`
- `POST /api/v1/approvals/:id/decision` — decisión humana; exige `approval:decide`
- `POST /api/v1/approvals/:id/resume` — reanudación explícita de la llamada persistida; exige `approval:resume`
- `GET/PUT /api/v1/provider/config`, `PUT/DELETE /api/v1/provider/api-key`, `POST /api/v1/provider/test`, `POST /api/v1/provider/reset`, `GET /api/v1/provider/defaults` — ajustes de proveedor (cifrados en reposo con AES-256-GCM; token `ALBRA_PROVIDER_SETTINGS_TOKEN`)
- `POST /api/v1/audio/transcribe` — ASR multipart con magic bytes + RBAC `audio:transcribe`
- `POST /a2a/v1/` + `GET /.well-known/agent-card.json` — A2A 1.0 cuando se monta un `a2a_server`
- `GET /internal/diagnostics` — reporte del Doctor; exige `diagnostics:read`

Errores con envelope congelado `{"error": {code, message, details?}}` (D-013).
**Fail-closed**: sin autenticador real (o token dev en producción), todo endpoint
autenticado responde `503 service_unavailable`.

Token de desarrollo (sólo `development`): `albra-dev-token`.

### Bridge de dispatch (fase 2 — `src/albra_specialization/crm/`)

El gemelo ya incluye SU primera especialización: el puente de dispatch con el
pipeline fail-closed completo (503 -> bearer -> HMAC-SHA256(rawBody+ts) ±300s ->
422 contrato -> 403 tenant -> 429 rate por org -> RBAC `crm:dispatch` ->
firewall/HITL -> idempotencia -> memoria T9 -> ACK + ejecución async). El
agente NUNCA responde por la respuesta HTTP: entrega por la API del bot
(`dispatchId` + `dropIfSuperseded`; `409 dispatch_superado` / `409 ai_paused`
son no-ops limpios). Ver [docs/CRM_BRIDGE_PLAN.md](docs/CRM_BRIDGE_PLAN.md).

```bash
npm run dev:crm        # runtime completo (seed API + POST /crm/dispatch) en :3005
npm run ecosistema     # boot local con secretos dev persistentes en .logs-ecosistema/
npm run ecosistema:stop

# Variables del puente:
#   ALBRA_CRM_HMAC_SECRET              (sin él: 503 fail-closed)
#   ALBRA_CRM_BOT_API_URL / ALBRA_CRM_BOT_API_KEY
#   ALBRA_CRM_DISPATCH_RATE_PER_MINUTE (default 240)
#   AGENT_RUNTIME_PORT                 (default 3005)
```

En development el principal `crm-gateway` (rol revisor) recibe el grant
EXPLÍCITO `crm:dispatch` + `execution:read:any` + HITL — sin grant,
`403 unauthorized_scope` (default-deny).

### CLI

```bash
npm run cli -- health       # snapshot de salud
npm run cli -- doctor       # diagnóstico completo
npm run cli -- birth        # birth contract
npm run cli -- capabilities # capacidades
npm run cli -- tools        # tools registradas
npm run cli -- config       # config redactada (sin secretos)
npm run cli -- audit        # últimas entradas de auditoría
npm run cli -- audit:verify # verificación de cadena tamper-evident
npm run cli -- run "tarea"  # corre el agente (Mock en CORE_ONLY)
```

---

## 🧬 Arquitectura

Ver [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para el mapa completo.

```
┌──────────────────────────────────────────────────────────────┐
│                    ALBRA AGENT SEED NODE                     │
├────────────┬────────────┬────────────┬──────────────────────┤
│  COGNITIVO │   MEMORIA  │  SEGURIDAD │      EJECUCIÓN       │
│  context   │  MemoryDV  │  firewall  │  execution runner    │
│  contracts │  provenance│  policy    │  idempotencia        │
│  providers │  evidence  │  autonomy  │  resilience          │
├────────────┼────────────┼────────────┼──────────────────────┤
│ INTEGRACIÓN│ EXTENSIB.  │ INTERFACES │   OBSERVABILIDAD     │
│ (fase 2-3) │  tools     │  api       │  audit (tamper-ev.)  │
│            │  skills    │  cli       │  doctor              │
│            │  capabilit.│  config    │  recovery            │
├────────────┴────────────┴────────────┴──────────────────────┤
│                      CORE (inmutable)                        │
│  types · identity · config · constants · base · errors       │
└──────────────────────────────────────────────────────────────┘
```

## 🔒 Principios Core

1. **NO HAY CONOCIMIENTO DE DOMINIO** — la semilla sabe CÓMO ser agente, no QUÉ hacer.
2. **Modo CORE_ONLY** — funcional sin credenciales externas (proveedor Mock).
3. **DEFAULT DENY** — toda acción externa pasa por el ActionFirewall; sin regla => deny.
4. **AUTONOMÍA ≠ PERMISO** — nivel alto de autonomía NO salta verificaciones de permisos.
5. **UNKNOWN nunca se vuelve FACT** — disciplina de evidencia reforzada en código + tests.
6. **Auditoría tamper-evident** — separada del log normal; encadenada por hash.
7. **Core inmutable** — el runtime no puede modificar su propio ADN.
8. **Modular y clonable** — `git clone` + capa de especialización = nuevo agente.
9. **Verificación clean-room** — `npm run clean-room` ejecuta 7 gates reales.
10. **Reporte honesto de estado** — el Doctor distingue IMPLEMENTED / MOCK / NOT_CONFIGURED / EXTERNAL_DEPENDENCY.

## 🌱 Contrato de Especialización

```bash
git clone https://github.com/ALBRA8/AGENTE-GENERAL-NODEJS.git AGENTE-MIO
cd AGENTE-MIO
```

Añade SOLO capas en `src/albra_specialization/` (ver [docs/SPECIALIZATION.md](docs/SPECIALIZATION.md)).
**Está prohibido**: modificar `src/albra_seed/`, reimplementar runtime/memoria/seguridad,
o hardcodear proveedores externos como dependencia obligatoria.

## 🧪 Testing

```bash
npm test              # 351 tests: unit + integration + golden + genetic
npm run typecheck     # tsc --noEmit
npm run build         # emite dist/ (tsc + rewriteRelativeImportExtensions)
```

## 📦 Dependencias

**Runtime**: `zod` (validación de contratos) — TODO lo demás es Node nativo
(`node:http`, `node:sqlite`, `node:crypto`, `node:fs`, `fetch`).
**Desarrollo**: `typescript`, `vitest`, `@types/node`.

Requiere **Node >= 22.5** (nativo `node:sqlite`); los scripts usan
`node --experimental-strip-types` (inofensivo en Node >= 23.6, donde ya es default).

## 📄 Licencia

MIT — ver [LICENSE](LICENSE).

## 🧭 Estado del Proyecto

| Aspecto | Estado |
|---|---|
| Versión semilla | `ALBRA_SEED_NODE_V1.0` |
| Entradas de ADN | **123** (`src/albra_seed/parity/dna.ts`) |
| Tests | **351** (29 archivos: unit/integration/golden/genetic) |
| Clean-room | **PASS (7/7 required)** |
| Paridad genética | **PASS** (`is_pure_seed=true`, 123/123 ADN) |
| Contaminación | **PASS** (`is_clean=true`, 127 archivos) |
| Birth contract | **PASS** (CORE_ONLY, sin credenciales) |
| Fase | **2 completa — bridge CRM + durable + skills/plugins/reasoning/learning/feedback** |
| Estado final | **`CODE_GATES_PASS — PRODUCTION_NOT_VERIFIED`** |

> Registro de certificación: [docs/CERTIFICATION.md](docs/CERTIFICATION.md).

---

**PRINCIPIO MAESTRO:**
> *NO CONSTRUYAS OTRO AGENTE. CONSTRUYE LA SEMILLA DE LA QUE PUEDAN NACER TODOS LOS AGENTES ALBRA.*
