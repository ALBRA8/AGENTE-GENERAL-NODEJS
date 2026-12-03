# CLEAN-ROOM — protocolo de verificación del gemelo Node

Espejo de `docs/CLEANROOM.md` de la semilla Python. El protocolo corre sobre
un checkout fresco y ejecuta 7 gates REALES en orden.

## Ejecución

```bash
npm run clean-room
```

Última línea esperada: `CLEAN-ROOM: PASS (7/7 required)`.

## Los 7 gates

| # | Gate | Qué prueba de verdad |
|---|---|---|
| A | node >= 22.5 | versión del runtime actual del proceso |
| B | node:sqlite | spawn real: `require('node:sqlite')` en un proceso hijo |
| C | typecheck | `tsc --noEmit` (strict, verbatimModuleSyntax) sobre todo el repo |
| D | birth contract | Runtime real + `birth()` con SQLite temporal: loop end-to-end contra Mock, write/read de memoria, append de auditoría |
| E | parity DNA | ParityChecker: 123/123 símbolos del ADN existen con el tipo declarado |
| F | contamination | ContaminationScanner: 0 marcadores de dominio en src/albra_seed |
| G | tests | `vitest run` completo (unit + integration + golden + genetic) |

## Alcance honesto (§ lo que NO verifica)

El clean-room NO verifica:
- Cifrado en reposo, backups, drills de restore (runbook de operaciones HITL).
- Firewall de red ni exposición real de la API en producción.
- Efectos secundarios de proveedores externos reales (fase 1 es CORE_ONLY).
- Comportamiento multi-host (SQLite local del mismo host, no red).

Esos controles requieren evidencia de producción aparte — por eso el estado
final es `CODE_GATES_PASS — PRODUCTION_NOT_VERIFIED`.

## CI (opcional)

La semilla no DEPENDE de CI (principio 9). Un workflow opcional puede ejecutar
`npm run clean-room` en push/PR sobre Node 22 y 24.
