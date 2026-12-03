# EXTENDING — cómo extender la semilla Node

Guía para añadir tools, skills, providers y hooks SIN tocar `src/albra_seed/`.

## 1. Añadir una tool

```ts
// src/albra_specialization/mi_especializacion/tools.ts
import { z } from "zod";
import type { ToolContract } from "albra-seed-node/..."; // o ruta relativa

export const mi_tool: ToolContract = {
  name: "mi_tool",
  description: "Hace algo de mi dominio.",
  permission: "tool.mi_tool.execute",   // exigida por el PolicyEngine
  risk: "medium",                        // low | medium | high
  supports_dry_run: true,
  input_schema: z.object({ dato: z.string().min(1) }).strict(),
  async execute(input, tool_ctx) {
    const { ctx, dry_run } = tool_ctx;   // RunContext org-scoped
    if (dry_run) return { simulated: true };
    return { hecho: true, dato: (input as { dato: string }).dato };
  },
};

// Registro (tras startup):
runtime.get_component("tool_registry").register(mi_tool);
// Grant de política (default deny):
runtime.get_component("policy_engine").add_rule({
  id: "mi.tool", action: "tool.mi_tool.execute", effect: "allow",
});
```

Reglas: toda tool declara `permission` y `risk`; sin regla de política NO se
ejecuta (default deny); el input SIEMPRE se valida contra `input_schema` (Zod)
y un input inválido es `422 contract_violation`.

## 2. Añadir una skill

```ts
const mi_skill = {
  name: "mi_skill",
  version: "1.0.0",
  description: "Procedimiento de mi dominio.",
  required_tools: ["mi_tool"],
  async run(ctx) {
    const resultado = await ctx.tool_executor.execute({
      name: "mi_tool",
      input: { dato: String(ctx.inputs["dato"] ?? "") },
    });
    return resultado;
  },
};
runtime.get_component("skill_registry").register(mi_skill);
```

El SkillValidator valida estructura (nombre, versión, descripción, run) al
registrar. La skill corre con el ToolExecutor completo (policy + dry-run + auditoría).

## 3. Añadir un provider externo

Los proveedores son PEREZOSOS: si falta la credencial, el constructor lanza
`ProviderUnavailableError` y el router cae a Mock.

```ts
import { OpenAICompatibleProvider } from "src/albra_seed/providers/openai.ts";

runtime.register_provider(   // PRIMACÍA: responde antes que el router
  new OpenAICompatibleProvider({
    name: "mi-proveedor",
    base_url: "https://api.miproveedor.com/v1",
    api_key: process.env["MI_API_KEY"] ?? null,
    model: "mi-modelo-1",
  }),
);
// O dentro del router (con fallback):
runtime.get_component("provider_router").registry.register(provider);
```

## 4. Hooks de fase (observar el loop)

```ts
runtime.add_phase_hook(async (event) => {
  // event: {phase, execution_id, correlation_id, at, data?}
  if (event.phase === "CHECK_PERMISSIONS") {
    // telemetría, tracing, alertas...
  }
});
```

## 5. Reglas de policy / firewall

```ts
// Política (RBAC + HITL):
runtime.get_component("policy_engine").add_rule({
  id: "dominio.exec", action: "api.execution.run", effect: "allow",
  permission: "execution:run", hitl: false,
});
// Firewall (veredictos sobre acciones):
runtime.get_component("firewall").add_rule({
  id: "dominio.allow", action: "dominio.*", verdict: "allow", priority: 10,
});
```

## 6. Stores durable

```ts
// Memoria durable (la instancia gana sobre el bootstrap):
runtime.register_memory_store(new SQLiteMemoryStore("/ruta.sqlite3"));
// HITL durable:
runtime.register("approval_engine",
  new ApprovalEngine(new SQLiteApprovalStore("/ruta-aprobaciones.sqlite3")));
```

## 7. Añadir checks al Doctor

```ts
runtime.get_component("doctor").add_check({
  name: "mi_check",
  async run(runtime) {
    // SONDEO REAL — jamás reportar HEALTHY+IMPLEMENTED sin probar.
    const ok = await probar_algo_de_verdad();
    return {
      status: ok ? "HEALTHY" : "ERROR",
      implementation_status: "IMPLEMENTED",
      detail: "probado de verdad",
    };
  },
});
```

## 8. Prohibiciones

- Modificar `src/albra_seed/**` (el contamination scanner y el parity guardan el ADN).
- Reimplementar runtime, memoria, doctor, seguridad, firewall, audit, evidence,
  provenance, observability, autonomy, resilience.
- Hardcodear proveedores externos como dependencia obligatoria del arranque.
- Persistir secretos en claro o loguear claves sensibles.
