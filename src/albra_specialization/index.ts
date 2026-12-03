/**
 * albra_specialization — capa de especialización (VACÍA por diseño en fase 1).
 *
 * Aquí viven las especializaciones de dominio. La semilla (src/albra_seed)
 * NUNCA importa este módulo: la dependencia va en una sola dirección
 * (especialización -> semilla).
 *
 * Fase 2 prevista: `crm/` — el bridge de dispatch con el pipeline
 * fail-closed -> bearer -> HMAC(raw body) -> contratos -> tenant_mismatch ->
 * rate limit -> RBAC -> firewall/HITL -> idempotencia -> memoria org -> ACK.
 * Ver docs/CRM_BRIDGE_PLAN.md en la raíz del repo.
 */

export const SPECIALIZATION_LAYER = "empty-fase-1";
