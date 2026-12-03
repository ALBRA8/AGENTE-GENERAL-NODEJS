# SPECIALIZATION — contrato de especialización del gemelo Node

Cómo crear un agente ALBRA especializado a partir de esta semilla, SIN tocar
la semilla.

## 1. Boundary

```
src/albra_seed/             ← INMUTABLE (no modificar al especializar)
src/albra_specialization/   ← la especialización vive aquí
```

Una especialización añade:

```
src/albra_specialization/
├── identity/      # AgentIdentity especializada (nombre, dominio, versión)
├── knowledge/     # hechos del dominio (con provenance + evidence, jamás "bare facts")
├── skills/        # procedimientos del dominio (SkillContract-compliant)
├── tools/         # tools del dominio (ToolContract-compliant)
├── providers/     # configs LLM específicas (opcional)
├── workflows/     # workflows del dominio (fase 2: WorkflowGraph-compliant)
├── policies/      # PolicyRuleSet del dominio
├── memory/        # dominios de memoria aislados
└── prompts/       # plantillas de prompt
```

## 2. Qué DEBE hacer una especialización

1. Registrar su identidad especializada (`create_specialized_identity`).
2. Declarar conocimiento con evidencia y provenance (UNKNOWN nunca es FACT).
3. Registrar tools/skills que implementen los contratos de la semilla.
4. Añadir reglas de policy/firewall para sus acciones (default deny la cubre).
5. Usar los stores de la semilla para memoria org-scoped.
6. Pasar el clean-room de la semilla SIN modificaciones (`npm run clean-room`).

## 3. Qué NO debe hacer (prohibiciones duras)

- **Modificar cualquier archivo bajo `src/albra_seed/`**.
- Reimplementar runtime, memoria, doctor, seguridad, firewall, audit, evidence,
  provenance, MCP, handoff, observability, autonomy, resilience, workflow engine.
- Hardcodear proveedores externos como dependencia requerida.
- Saltarse el firewall/policy para "acciones de dominio" (no hay excepciones).
- Persistir secretos en claro.

## 4. Ejemplo de arranque de una especialización

```ts
import { load_env_file } from "../albra_seed/config/loader.ts";
import { SeedConfig } from "../albra_seed/core/config.ts";
import { Runtime } from "../albra_seed/runtime/runtime.ts";
import { Agent } from "../albra_seed/runtime/agent.ts";
import { create_specialized_identity } from "../albra_seed/core/identity.ts";
import { install_dev_rules, start_api_server } from "../albra_seed/api/server.ts";

await load_env_file();
const runtime = new Runtime(SeedConfig.from_env());

// Registra componentes de la especialización ANTES del startup (primacía):
runtime.register("authenticator", mi_authenticator_real);  // p. ej. JWT

await runtime.startup();
const identity = create_specialized_identity("agente-mi-dominio", "mi-dominio");
const agent = new Agent(identity, runtime);

// Bootstrap de desarrollo (reglas firewall/policy) — igual que render_app.py:
if (runtime.config.environment === "development") install_dev_rules(runtime);

await runtime.birth();          // snapshot del nacimiento
const server = await start_api_server(runtime, { port: runtime.config.api_port });
```

## 5. El bridge CRM como primera especialización

`docs/CRM_BRIDGE_PLAN.md` documenta el plan completo de fase 2: el pipeline de
dispatch del CRM (fail-closed → bearer → HMAC raw body → contratos Zod →
tenant_mismatch → rate limit → RBAC → firewall/HITL → idempotencia → memoria
org → ACK) como especialización pura — la semilla no sabe NADA del CRM
(invariante de contaminación verificado por `npm run contamination`).

## 6. Por qué esta regla existe

- La semilla debe poder nacer en CUALQUIER dominio sin cambios.
- La pureza se verifica mecánicamente (parity + contamination).
- Actualizar la semilla (pull) jamás rompe una especialización bien hecha.
