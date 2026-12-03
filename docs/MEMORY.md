# MEMORIA — albra-seed-node (MemoryDV)

MemoryDV con aislamiento multi-tenant, provenance y disciplina de evidencia.
Espejo de `docs/MEMORY.md` de la semilla Python.

## 1. Clave de aislamiento (T9, S4.4)

Cada operación de memoria lleva la clave de aislamiento con orden CONGELADO
(`MEMORY_ISOLATION_KEY_ORDER`):

```
(org_id, agent_id, domain, user_id, context_id)
   ↑ org_id SIEMPRE PRIMERO
```

En SQLite, `org_id` es la primera columna tras el id y el índice de aislamiento
es `(org_id, agent_id, domain, user_id, context_id)`.

## 2. Validación D-014 en cada operación

Un `agent_id` con prefijo `org:<X>` rechaza un `org_id` que no coincida con
`PermissionDeniedError`, en TODAS las operaciones (`MemoryIsolator.validate_identity`):

```
MemoryIsolator.validate_identity("org_a", "org:org_b")  → PermissionDeniedError
MemoryIsolator.validate_identity("org_a", "org:org_a")  → OK
MemoryIsolator.validate_identity("org_a", "agente-libre") → OK (identidad universal)
```

## 3. Garantías por operación

| Operación | Cross-org |
|---|---|
| `recall(query)` | **0 filas** (el WHERE de SQL incluye `org_id = ?` siempre) |
| `read(id, org_id)` | registro de otra org ⇒ `PermissionDeniedError` |
| `delete(id, org_id)` | idem `PermissionDeniedError` (el registro no se pierde: se rechaza) |
| `clear_domain(org, domain)` | org-scoped; jamás toca otra org |
| `count(org_id?)` | sin org_id cuenta global (diagnóstico), con org_id cuenta aislada |

## 4. Stores

| Store | Durable | Uso |
|---|---|---|
| `InMemoryMemoryStore` | no | default del birth contract; dev hermético |
| `SQLiteMemoryStore` | sí | `ALBRA_MEMORY_DB=/ruta.sqlite3` (node:sqlite nativo) |

- Ambos implementan la MISMA interfaz `MemoryStore` — el manager no sabe cuál usa.
- **Migración aditiva**: una base legacy sin columna `org_id` recibe
  `ALTER TABLE ADD COLUMN org_id DEFAULT ''` sin pérdida de datos; los registros
  legacy viven en el bucket `""` y jamás se mezclan con buckets de orgs.
- Si SQLite falla al abrir/migrar, `startup()` FALLA (sin fallback silencioso).

## 5. Regla FACT unificada (BLOQ-MEM)

`MemoryProvenance` reutiliza la compuerta del `EvidenceManager` (una sola regla):

- FACT exige `confidence >= 0.9` **Y** `source_type ∈ {tool, external, verified_provider}`.
- **UNKNOWN nunca se promueve a FACT** (bloqueado en código, verificado en tests).
- Todo `MemoryRecord` nace con `is_fact: false` salvo evidencia elegible.
- `MemoryProvenance.assert_fact(record)` verifica is_fact + confidence + source_type
  (usado por auditoría/tests).

## 6. Retrieval con límites y redacción

`MemoryRetriever.retrieve()`:
- `max_results` con cap duro de 50.
- Scoring simple por coincidencia de términos (fase 1); vector search en fase 3.
- Redacción profunda de metadata (claves con patrones de secretos → `[REDACTED]`)
  ANTES de exponer registros hacia HTTP/CLI.

## 7. Ciclo de vida (memoria de trabajo)

`MemoryLifecycle.cleanup_working_memory(org_id, ttl_ms)`:
- Limpia registros del dominio `session` de UNA organización cuyo `created_at`
  sea anterior al TTL.
- Nunca toca registros de otra organización.

## 8. Provenance (linaje)

`ProvenanceTracker` / `ProvenanceChain`:
- Cada paso registra `{seq, actor, action, resource, at, correlation_id}`.
- `chain.verify()` valida continuidad de la secuencia (1..n sin huecos).
- `InMemoryProvenanceStore` en fase 1; store SQLite en fase 2.

## 9. Prohibiciones

- Leer/escribir memoria cruzando organizaciones (bloqueado y auditado).
- Persistir secretos en metadata sin redacción.
- Promocionar UNKNOWN a FACT (invariante).
- Silenciar un fallo de SQLite configurable (fail hard).
