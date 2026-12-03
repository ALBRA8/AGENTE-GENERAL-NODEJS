# CERTIFICATION — albra-seed-node V1.0

> Registro canónico de gates y números. REGENERA todo con `npm run clean-room`
> (los números de este documento se reproducen con el comando, no al revés).

## Gates de código (fase 1 + fase 2 completa: bridge 2.1, durable 2.2, skills/plugins/reasoning/learning/feedback 2.3)

| Gate | Comando | Resultado |
|---|---|---|
| Typecheck | `npm run typecheck` (tsc --noEmit, strict) | PASS (0 errores) |
| Birth contract | `npm run birth` | **PASS** — `runtime_ready=true`, `mock_available=true`, `agent_loop_ok=true`, `memory_ok=true`, `audit_ok=true`, `external_providers=[]`, `bootstrap_source=auto` |
| Paridad genética | `npm run parity` | **PASS** — 123/123 entradas de ADN, `is_pure_seed=true` |
| Contaminación | `npm run contamination` | **PASS** — `is_clean=true`, 127 archivos, 0 hallazgos |
| Tests | `npm test` (vitest run) | **PASS** — 351 tests, 29 archivos |
| Build | `npm run build` | PASS — `dist/` importable (incluye `albra_specialization/crm/`) |
| Clean-room | `npm run clean-room` | **PASS (7/7 required)** |

## Desglose de tests (351)

| Suite | Archivos | Tests |
|---|---|---|
| Unit | 22 | 292 (incluye fase 2.2: 27 jobs, 20 scheduler, 21 workflows, 8 dispatch ledger, 17 suspensión; fase 2.3: 19 plugins, 16 reasoning, 12 decisiones/consolidación, 20 learning/feedback) |
| Integration (API real + bridge CRM) | 3 | 45 (19 API + 22 pipeline del puente + 4 cross-repo) |
| Golden (birth + flujos end-to-end) + Genetic | 4 | 17 |
| **Total** | **29** | **351** |

Cobertura de invariantes crítica (ejemplos):
- Firewall: default deny, orden kill switch > cooldown > rate limit > reglas.
- Memoria: cross-org recall 0 filas; read/delete cross-org => PermissionDenied;
  D-014 en identidad; migración aditiva legacy sin pérdida de datos.
- Evidencia: UNKNOWN jamás promueve a FACT; FACT exige confianza >= 0.9 y
  source_type verificable.
- Auditoría: mutación retroactiva rompe la cadena en el eslabón exacto.
- HITL: 202 + roundtrip pendientes/decisión/409 vía API real.
- API: fail-closed 503 en producción sin autenticador real; 401/403/404/405/409/422.
- Bridge de dispatch (fase 2): 503 sin secreto; 401 bearer/HMAC crudo expirado o
  adulterado; 422 contrato con errores saneados; 403 tenant_mismatch (X-Org-Id
  y D-014); 403 unauthorized_scope sin grant; 429 con Retry-After por org;
  no_matching_rule / kill switch; HITL 202 + roundtrip con aprobación y
  rechazo; memoria T9 antes del ACK; replay sin re-ejecutar; entrega a la API
  del bot con `dispatchId` + `dropIfSuperseded`; 409 `dispatch_superado` /
  `ai_paused` como no-op limpio; bot 500 -> reintentos + outcome honesto;
  cross-repo con el proceso real, secreto compartido y SIGTERM limpio.
- Ejecución durable (fase 2.2): cola FIFO durable que sobrevive la reapertura
  del archivo; dispatch ledger — slot único por call_id, claim one-shot entre
  workers, complete sólo con el token vigente, outcome `uncertain` jamás
  reintentable; migración aditiva de base legacy sin call_id verificada;
  scheduler — cron sin dependencias con semántica Python de dow, loop de
  fondo que jamás muere por un error de dispatch; workflows — ciclo detectado
  por Kahn en build, fallback que salva el run, HITL pausa + resume con input
  humano persistido en el estado; suspensión durable — digest canónico
  independiente del orden de claves y JSON estricto, decisión idempotente con
  autorización obligatoria, claim único con binding estricto, `:memory:`
  prohibido, schema_version desconocida falla cerrada, dos instancias sobre
  el mismo archivo se observan por polling.
- Recovery: rechaza estrategias peligrosas; SECURITY/UNKNOWN jamás auto-recuperan.
- Skills formales + plugins (fase 2.3): skill inactiva no ejecuta; permisos
  faltantes => resultado fallido con lista de missing; timeout duro del
  handler; lifecycle removed terminal y transiciones inválidas rechazadas;
  plugin inválido se registra deshabilitado con health=invalid; enable exige
  dependencias habilitadas; disable deshabilita dependientes en cascada;
  desregistrar un plugin con dependientes está prohibido; manifiesto corrupto
  => placeholder con errores y sin activación.
- Reasoning (fase 2.3): plan en orden topológico; ciclo de dependencias se
  rompe sin colgar; LLM con JSON válido produce descomposición marcada
  source=llm; parseo best-effort jamás fabrica steps; plantillas builtin
  protegidas sin override explícito; variables ausentes quedan tal cual.
- Decisiones + consolidación (fase 2.3): round-trip decisión ⇄ memoria
  conservando id; cross-org read => null (adaptación honesta del store
  estricto Node); decisión jamás nace como FACT; consolidación sólo promueve
  episodic→semantic y `can_promote_to_fact` es compuerta dura siempre falsa.
- Learning (fase 2.3): propose normaliza a PROPOSED limpio (no se cuelan
  pre-aprobados); PROPOSED→APPLIED prohibido con LearningError; apply()
  idempotente; supersede no toca la nueva; el generador de propuestas es
  inerte (nunca persiste); generador: feedback >= 3 mismo tipo+target,
  outcome negativo por keyword, feedback negativo/mismatch y trazas con error.
- Feedback (fase 2.3): auto-correlación desde AsyncLocalStorage; summary con
  los 6 tipos presentes; link_to_decision como upsert canónico; stores
  InMemory y SQLite con query por agent/exec/type.

## Invariantes estructurales verificados

1. Mock no eliminable del registry (CORE_ONLY siempre tiene fallback).
2. El registro explícito del llamador gana sobre el bootstrap (birth §5).
3. Primacía del provider directo sobre el router (birth §6).
4. Transiciones de lifecycle inválidas => LifecycleError (sin silencios).
5. `REQUIRED_FOR_READINESS` = exactamente `("provider_router",)`.
6. org_id PRIMERO en la clave de aislamiento y en el WHERE de SQL.
7. AuditLog y TamperEvidentAuditLog son clases separadas, jamás conflacionadas.

## Estado final

**`CODE_GATES_PASS — PRODUCTION_NOT_VERIFIED`**

Los gates de código pasan. La verificación de producción (runbook HITL,
cifrado en reposo, drills de backup, firewall de red, efectos externos reales)
requiere evidencia aparte — igual que en la semilla Python.
