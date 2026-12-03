# BIRTH CONTRACT — ALBRA AGENT SEED NODE V1.0

> **Estado**: Activo desde fase 1.
> **Alcance**: `src/albra_seed/runtime/runtime.ts` (`Runtime.startup()`, `Runtime.birth()`),
> `src/albra_seed/runtime/agent.ts` (`Agent.resolve_direct_provider()`).
> **Invariantes**: los proveedores externos NUNCA son requeridos para el nacimiento;
> Mock es el default de nacimiento; el registro explícito del llamador SIEMPRE gana.

---

## 1. Qué significa "nacer"

Una semilla ALBRA Node está **nacida** cuando, partiendo de un `Runtime()` vacío
construido con `SeedConfig()` por defecto (modo CORE_ONLY — sin credenciales de
proveedores externos), el runtime puede:

1. transitar `uninitialized → initializing → ready`,
2. exponer un componente `provider_router`,
3. hacer alcanzable el Mock siempre-presente a través de ese router,
4. ejecutar el loop universal end-to-end (RECEIVE → … → RESPOND) contra el
   Mock, produciendo un `AgentResponse` no vacío,
5. escribir y leer de vuelta un registro de memoria, y
6. anexar una entrada al log de auditoría.

No se contacta NINGÚN servicio externo. No se requiere registro manual.
La semilla está viva en el momento en que `runtime.startup()` (o, equivalentemente,
`runtime.birth()`) retorna.

## 2. Qué verifica `Runtime.birth()`

`Runtime.birth()` ejecuta `startup()` si el runtime sigue `uninitialized` y
devuelve un snapshot con estas claves:

| Clave | Tipo | Significado |
|---|---|---|
| `identity` | `AgentIdentity` | Identidad semilla usada al nacer. |
| `seed_version` | `string` | De `identity.seed_version` — la semilla se conoce a sí misma. |
| `runtime_ready` | `boolean` | Resultado de `runtime.readiness()`. |
| `phase` | `string` | Fase del ciclo de vida (esperado `"ready"`). |
| `mock_available` | `boolean` | Mock alcanzable vía el router. |
| `agent_loop_ok` | `boolean` | `Agent.run("birth")` produjo respuesta no vacía. |
| `memory_ok` | `boolean` | Un `MemoryRecord` se escribió y leyó idéntico. |
| `audit_ok` | `boolean` | Una entrada se anexó al AuditLog. |
| `external_providers` | `string[]` | Nombres de providers `is_external=true` — `[]` en CORE_ONLY. |
| `bootstrap_source` | `"auto" \| "caller" \| null` | `"auto"` si startup bootstrapeó el router, `"caller"` si el llamador lo registró. |
| `born_at` | `string` (ISO) | Timestamp del snapshot. |

Un snapshot sano en CORE_ONLY tiene los cuatro booleanos `*_ok` en `true`,
`external_providers == []`, `runtime_ready == true` y `bootstrap_source == "auto"`.

Verificación en consola: `npm run birth` → última línea `BIRTH: PASS`.

## 3. Los proveedores externos NUNCA son requeridos para nacer

`SeedConfig.is_core_only()` retorna `true` cuando ninguna de
`openai_api_key`, `anthropic_api_key`, `groq_api_key`, `zai_api_key`,
`nvidia_api_key`, `ollama_base_url` está configurada. En ese modo:

* `Runtime.startup()` auto-crea un `ProviderRouter()` (que auto-crea un
  `ProviderRegistry` pre-cargado con el `MockProvider` siempre-presente).
* `Runtime.birth()` no contacta ningún servicio externo; ejecuta una tarea
  no-op `Agent.run("birth")` cuya respuesta produce el Mock
  (eco: `"[mock] birth"`).

Los proveedores externos (OpenAI / Anthropic / Groq / Z.AI / NVIDIA / Ollama)
pueden registrarse DESPUÉS del nacimiento vía `runtime.register_provider(...)`
o en el registry del router, pero su ausencia nunca bloquea el nacimiento.
Los proveedores mal configurados se registran en el log y el router sigue con
Mock (sin fallback silencioso que mienta: el Doctor reporta MOCK).

## 4. Mock es el default de nacimiento

El `MockProvider` (`src/albra_seed/providers/mock.ts`) es el único proveedor
garantizado al nacer:

* `is_mock = true`, `is_external = false`.
* `health()` siempre retorna `true`.
* `complete(messages)` produce una `ProviderCompletion` determinista
  (eco del último mensaje USER, prefijado con `"[mock] "`). Sin aleatoriedad,
  sin red.
* El constructor de `ProviderRegistry` auto-registra un `MockProvider`
  (`ensure_mock()`), y `ProviderRegistry.unregister("mock")` es un no-op
  (Mock no se puede eliminar) — así CORE_ONLY siempre tiene fallback.

## 5. El registro explícito del llamador siempre gana

`Runtime.startup()` comprueba `if (!this.has_component("provider_router"))`
antes de bootstrapear. Si el llamador ya registró un `provider_router` (su
propio router, un stub, o cualquier objeto que satisfaga el contrato de
ruteo), el bootstrap se OMITE y el componente del llamador queda intacto;
`bootstrap_source` queda `"caller"`.

`Runtime.birth()` aplica la misma regla a `memory` (manager de memoria) y
`audit_logger`: si el llamador ya proveyó uno (via `register_memory_store(...)`
o `runtime.register("audit_logger", ...)`), el birth usa ese; si no, el birth
auto-crea `InMemoryMemoryStore` / `AuditLog`. El llamador puede reemplazarlos
después — `runtime.register(name, ...)` siempre sobreescribe el slot.

## 6. Resolución de proveedor del Agent (birth contract §6)

`Agent.resolve_direct_provider()` resuelve el LLM así:

1. Si `runtime.register_provider(provider)` fue llamado al menos una vez, el
   PRIMER provider registrado (prefiriendo `identity.providers`) es llamado
   directamente. Esto preserva el contrato pre-GAP-5: los callers que registran
   un Mock/Stub custom esperan que ese responda cada request.
2. Si no, se llama al componente `provider_router`. El router itera su
   `ProviderRegistry` y termina en Mock cuando no hay otro proveedor.
3. Si no hay ni providers ni router, la fase emite un draft no-op
   (`"[noop] ..."`) para que el resto del loop continúe (degradación
   CORE_ONLY elegante).

## 7. Contrato de readiness

`Runtime.readiness()` retorna `true` si y sólo si:

* la fase del ciclo de vida es `ready` o `running`, Y
* cada nombre en `REQUIRED_FOR_READINESS` (`("provider_router",)`) está
  presente en los componentes.

Porque `startup()` auto-registra `provider_router`, `readiness()` retorna
`true` inmediatamente después de `await runtime.startup()` en modo CORE_ONLY —
sin `runtime.register("provider_router", ...)` manual.

`REQUIRED_FOR_READINESS` es intencionalmente una lista de exactamente un nombre.
Añadir más nombres forzaría a cada capa de especialización a registrar
componentes extra antes de poder reportar readiness — eso es lo OPUESTO al
birth contract. Especializaciones que quieran checks más estrictos pueden
subclasificar `Runtime` y sobreescribir `readiness()`.

## 8. Fallos duros (sin fallback silencioso)

* Si `ALBRA_MEMORY_DB` apunta a un archivo y SQLite falla al abrirse/migrarse,
  `startup()` FALLA (no cae silenciosamente a memoria volátil).
* Si `ALBRA_APPROVAL_DB_PATH` está configurada y SQLite falla, `startup()` FALLA.
* En producción, un `ALBRA_DEV_TOKEN` por defecto es un error duro de config.
