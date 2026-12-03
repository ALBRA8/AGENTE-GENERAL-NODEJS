/**
 * albra_seed — API pública de la semilla Node.
 *
 * `import { Runtime, Agent, SeedConfig } from "albra-seed-node"` (o por ruta
 * relativa dentro del repo). Nada fuera de src/ importa módulos internos.
 */

// Núcleo
export { SeedConfig } from "./core/config.ts";
export { SEED_VERSION, RUNTIME_VERSION } from "./core/constants.ts";
export { create_default_identity, create_specialized_identity } from "./core/identity.ts";
export type { AgentIdentity } from "./core/identity.ts";
export {
  SeedError,
  PermissionDeniedError,
  FirewallDeniedError,
  ApprovalRequiredError,
  ContractViolationError,
  NotFoundError,
  ValidationError,
} from "./core/errors.ts";

// Runtime
export { Runtime } from "./runtime/runtime.ts";
export type { BirthSnapshot } from "./runtime/runtime.ts";
export { Agent, DEFAULT_AGENT_PERMISSIONS } from "./runtime/agent.ts";
export { AgentLoop } from "./runtime/loop.ts";
export { LifecycleManager } from "./runtime/lifecycle.ts";

// Proveedores
export { MockProvider } from "./providers/mock.ts";
export { ProviderRegistry } from "./providers/registry.ts";
export { ProviderRouter } from "./providers/router.ts";
export { OpenAICompatibleProvider } from "./providers/openai.ts";
export { ZAIProvider, NVIDIAProvider, OllamaProvider } from "./providers/zai.ts";

// Memoria
export { MemoryManager } from "./memory/manager.ts";
export { MemoryIsolator } from "./memory/isolator.ts";
export { MemoryProvenance } from "./memory/provenance.ts";
export { MemoryRetriever } from "./memory/retriever.ts";
export { InMemoryMemoryStore } from "./memory/inmemory_store.ts";
export { SQLiteMemoryStore } from "./memory/sqlite_store.ts";

// Auditoría
export { AuditLog } from "./audit/normal.ts";
export { TamperEvidentAuditLog } from "./audit/tamper_evident.ts";
export { ChainVerifier } from "./audit/verifier.ts";

// Seguridad
export { ActionFirewall } from "./firewall/firewall.ts";
export { KillSwitch } from "./firewall/kill_switch.ts";
export { RateLimiter } from "./firewall/rate_limit.ts";
export { PolicyEngine } from "./policy/engine.ts";
export { AutonomyManager } from "./autonomy/manager.ts";
export { AutonomyProfile } from "./autonomy/profile.ts";
export { AutonomyLevel } from "./autonomy/levels.ts";
export { ApprovalEngine } from "./approvals/engine.ts";
export { InMemoryApprovalStore } from "./approvals/memory_store.ts";
export { SQLiteApprovalStore } from "./approvals/sqlite_store.ts";
export { DevTokenAuthenticator, NoopAuthenticator } from "./security/auth.ts";
export { has_permission, ROLES } from "./security/roles.ts";

// Ejecución
export { ExecutionRunner } from "./execution/runner.ts";
export { ExecutionTrace } from "./execution/trace.ts";
export { IdempotencyManager, idempotency_key } from "./execution/idempotency.ts";
export { with_timeout, RetryExecutor, CircuitBreaker } from "./resilience/index.ts";

// Ejecución durable (fase 2.2): jobs, scheduler, workflows
export { Job, JOB_STATUSES } from "./jobs/job.ts";
export type { JobStatus, JobData } from "./jobs/job.ts";
export { InMemoryJobQueue } from "./jobs/queue.ts";
export type { JobQueue } from "./jobs/queue.ts";
export { SQLiteJobQueue } from "./jobs/sqlite_queue.ts";
export { InMemoryJobHistory, SQLiteJobHistory } from "./jobs/history.ts";
export type { JobHistory } from "./jobs/history.ts";
export { JobManager } from "./jobs/manager.ts";
export type { JobHandler } from "./jobs/manager.ts";
export { Trigger, OneShotTrigger, IntervalTrigger, CronTrigger } from "./scheduler/trigger.ts";
export { ScheduledTask } from "./scheduler/task.ts";
export { Scheduler } from "./scheduler/scheduler.ts";
export type { DispatchFn } from "./scheduler/scheduler.ts";
export { WorkflowGraph, WorkflowCycleError, WorkflowValidationError } from "./workflows/graph.ts";
export type { WorkflowDefinition } from "./workflows/graph.ts";
export { WorkflowState, WORKFLOW_RUN_STATUSES } from "./workflows/state.ts";
export type { WorkflowRunStatus } from "./workflows/state.ts";
export { normalize_step, step_is_decision, WORKFLOW_STEP_TYPES } from "./workflows/step.ts";
export type { WorkflowStepData, WorkflowStepType, RetryPolicy, WorkflowBranch } from "./workflows/step.ts";
export { WorkflowExecutor, WorkflowExecutionFailed } from "./workflows/executor.ts";
export type { StepHandler } from "./workflows/executor.ts";
export { WorkflowEngine } from "./workflows/engine.ts";
export { WorkflowRegistry, WorkflowNotFoundError, WorkflowAlreadyRegisteredError } from "./workflows/registry.ts";

// Suspensión HITL durable (fase 2.2)
export {
  SuspendedExecutionCoordinator,
  SuspendedExecutionError,
  canonical_arguments_sha256,
} from "./approvals/suspension.ts";
export type { SuspendedExecution, SuspendedExecutionState } from "./approvals/suspension.ts";
export { SQLiteSuspendedExecutionCoordinator } from "./approvals/suspended_sqlite_store.ts";
export type { DispatchOutcome } from "./approvals/suspended_sqlite_store.ts";

// Tools / Skills / Capabilities
export { ToolRegistry } from "./tools/registry.ts";
export { ToolExecutor } from "./tools/executor.ts";
export { register_infra_tools } from "./tools/infra_tools.ts";
export { SkillRegistry, SkillExecutor } from "./skills/registry.ts";
export { CapabilityRegistry, CapabilityResolver } from "./capabilities/registry.ts";

// API / CLI
export { create_api_server, start_api_server, install_dev_rules } from "./api/server.ts";
export { main as cli_main } from "./cli/cli.ts";

// Doctor / Recovery / Observability
export { Doctor } from "./doctor/doctor.ts";
export { RecoveryManager, ErrorClassifier } from "./recovery/manager.ts";
export { StructuredLogger, redact_secrets } from "./observability/logger.ts";
export { MetricsRegistry } from "./observability/metrics.ts";
export { ContextManager } from "./context/manager.ts";
export { correlation } from "./context/correlation.ts";

// Contracts / Evidence
export { Contract, define_contract } from "./contracts/base.ts";
export { ContractRegistry } from "./contracts/registry.ts";
export { EvidenceManager, is_fact_eligible } from "./evidence/manager.ts";

// Paridad / Pureza
export { DNA_ENTRIES, DNA_TOTAL } from "./parity/dna.ts";
export { ParityChecker } from "./parity/checker.ts";
export { scan_directory } from "./contamination/scanner.ts";
