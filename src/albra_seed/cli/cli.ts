/**
 * CLI de la semilla — `albra-node <comando>`.
 * Comandos: health, doctor, capabilities, tools, config, audit, birth, help.
 */

import { load_env_file } from "../config/loader.ts";
import { ConfigManager } from "../config/manager.ts";
import { Runtime } from "../runtime/runtime.ts";
import { Agent } from "../runtime/agent.ts";
import { create_default_identity } from "../core/identity.ts";
import { ChainVerifier } from "../audit/verifier.ts";
import { can_read_audit } from "../security/audit_acl.ts";
import { DevTokenAuthenticator } from "../security/auth.ts";
import { print_table, print_kv } from "./formatter.ts";

export interface CliResult {
  exit_code: number;
}

async function with_runtime<T>(fn: (runtime: Runtime) => Promise<T>): Promise<T> {
  load_env_file();
  const runtime = new Runtime();
  await runtime.startup();
  try {
    return await fn(runtime);
  } finally {
    await runtime.shutdown();
  }
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<CliResult> {
  const as_json = argv.includes("--format") && argv[argv.indexOf("--format") + 1] === "json";
  const command = argv.find((a) => !a.startsWith("--")) ?? "help";

  switch (command) {
    case "health": {
      return with_runtime(async (runtime) => {
        const doctor = runtime.get_component("doctor") as import("../doctor/doctor.ts").Doctor;
        const report = await doctor.diagnose(runtime);
        if (as_json) {
          console.log(JSON.stringify({ phase: runtime.lifecycle.phase, overall: report.overall, checks: report.checks }, null, 2));
        } else {
          console.error(`fase: ${runtime.lifecycle.phase}  overall: ${report.overall}`);
          print_table(["check", "status", "impl", "ms"], report.checks.map((c) => [c.name, c.status, c.implementation_status, String(c.duration_ms)]));
        }
        return { exit_code: 0 };
      });
    }
    case "doctor": {
      return with_runtime(async (runtime) => {
        const doctor = runtime.get_component("doctor") as import("../doctor/doctor.ts").Doctor;
        const report = await doctor.diagnose(runtime);
        console.log(JSON.stringify(report, null, as_json ? 2 : 0));
        return { exit_code: report.overall === "HEALTHY" ? 0 : 1 };
      });
    }
    case "capabilities": {
      return with_runtime(async (runtime) => {
        const capabilities = runtime.get_component("capabilities") as import("../capabilities/registry.ts").CapabilityRegistry;
        const list = capabilities.list();
        if (as_json) console.log(JSON.stringify(list, null, 2));
        else print_table(["capability", "descripción", "componentes"], list.map((c) => [c.name, c.description, c.components.join(",")]));
        return { exit_code: 0 };
      });
    }
    case "tools": {
      return with_runtime(async (runtime) => {
        const executor = runtime.get_component("tool_executor") as import("../tools/executor.ts").ToolExecutor;
        const tools = executor.describe_tools();
        if (as_json) console.log(JSON.stringify(tools, null, 2));
        else print_table(["tool", "permiso", "riesgo"], tools.map((t) => [t.name, t.permission, t.risk]));
        return { exit_code: 0 };
      });
    }
    case "config": {
      const manager = new ConfigManager();
      const view = manager.redacted_view();
      console.log(JSON.stringify(view, null, as_json ? 2 : 0));
      return { exit_code: 0 };
    }
    case "audit": {
      return with_runtime(async (runtime) => {
        // La CLI opera como principal dev local (mismo token que el runtime).
        const principal = await new DevTokenAuthenticator(runtime.config.dev_token).verify(runtime.config.dev_token);
        if (!principal || !can_read_audit(principal)) {
          console.error("audit: acceso denegado (se requiere audit:read)");
          return { exit_code: 3 };
        }
        const audit = runtime.get_component("audit_logger") as import("../audit/normal.ts").AuditLog;
        const entries = audit.list({ limit: 20 });
        if (as_json) console.log(JSON.stringify(entries, null, 2));
        else
          print_table(
            ["ts", "actor", "action", "outcome"],
            entries.map((e) => [e.ts, e.actor, e.action, e.outcome]),
          );
        return { exit_code: 0 };
      });
    }
    case "audit:verify": {
      return with_runtime(async (runtime) => {
        const chain = runtime.get_component("tamper_evident_audit") as import("../audit/tamper_evident.ts").TamperEvidentAuditLog;
        const result = ChainVerifier.verify_chain(chain.entries);
        console.log(JSON.stringify(result, null, 2));
        return { exit_code: result.valid ? 0 : 1 };
      });
    }
    case "birth": {
      return with_runtime(async (runtime) => {
        const snapshot = await runtime.birth();
        console.log(JSON.stringify(snapshot, null, 2));
        const ok = snapshot.agent_loop_ok && snapshot.memory_ok && snapshot.audit_ok && snapshot.runtime_ready;
        return { exit_code: ok ? 0 : 1 };
      });
    }
    case "run": {
      const task = argv[argv.indexOf("run") + 1];
      if (!task) {
        console.error("uso: albra-node run \"<tarea>\"");
        return { exit_code: 2 };
      }
      return with_runtime(async (runtime) => {
        const agent = new Agent(create_default_identity("cli-agent"), runtime);
        const response = await agent.run(task);
        console.log(response.content);
        return { exit_code: 0 };
      });
    }
    case "help":
    default: {
      print_kv("albra-node — CLI de la semilla", {
        "health": "snapshot de salud del runtime",
        "doctor": "diagnóstico completo (JSON)",
        "capabilities": "capacidades declaradas",
        "tools": "tools registradas",
        "config": "config redactada (sin secretos)",
        "audit": "últimas entradas de auditoría",
        "audit:verify": "verifica cadena tamper-evident",
        "birth": "ejecuta el birth contract",
        "run <tarea>": "corre el agente (Mock en CORE_ONLY)",
        "--format json": "salida JSON",
      });
      return { exit_code: command === "help" ? 0 : 2 };
    }
  }
}

// Ejecución directa: node --experimental-strip-types src/albra_seed/cli/cli.ts
if (process.argv[1]?.includes("cli.ts")) {
  main().then((result) => process.exit(result.exit_code)).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
