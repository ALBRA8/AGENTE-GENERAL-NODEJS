import { describe, expect, it } from "vitest";

import { ToolRegistry } from "../../src/albra_seed/tools/registry.ts";
import { ToolExecutor } from "../../src/albra_seed/tools/executor.ts";
import { DryRunExecutor } from "../../src/albra_seed/tools/dry_run.ts";
import { create_echo_tool, create_noop_tool, create_timestamp_tool, register_infra_tools, INFRA_TOOL_NAMES } from "../../src/albra_seed/tools/infra_tools.ts";
import { PolicyEngine } from "../../src/albra_seed/policy/engine.ts";
import { AuditLog } from "../../src/albra_seed/audit/normal.ts";
import { SkillRegistry, SkillExecutor } from "../../src/albra_seed/skills/registry.ts";
import { CapabilityRegistry, CapabilityResolver, register_seed_capabilities } from "../../src/albra_seed/capabilities/registry.ts";
import { ValidationError, FirewallDeniedError, ContractViolationError, NotFoundError } from "../../src/albra_seed/core/errors.ts";
import { make_runtime, cleanup_runtime } from "../helpers.ts";
import type { RunContext } from "../../src/albra_seed/core/types.ts";

function make_ctx(org_id = ""): RunContext {
  return {
    execution_id: "exec-1", correlation_id: "corr-1", org_id, agent_id: "agent",
    task: "t", inputs: {}, outputs: {}, created_at: new Date().toISOString(),
  };
}

describe("ToolRegistry + infra tools", () => {
  it("registra las 5 infra tools", () => {
    const registry = new ToolRegistry();
    register_infra_tools(registry);
    expect(registry.names()).toEqual([...INFRA_TOOL_NAMES].sort());
  });

  it("rechaza tools sin permiso o con nombre inválido", () => {
    const registry = new ToolRegistry();
    const bad = create_echo_tool();
    expect(() => registry.register({ ...bad, permission: "" })).toThrow(ValidationError);
    expect(() => registry.register({ ...bad, name: "con espacio" })).toThrow(ValidationError);
  });
});

describe("ToolExecutor — policy + dry-run + auditoría", () => {
  function make_executor(policy?: PolicyEngine): ToolExecutor {
    const registry = new ToolRegistry();
    register_infra_tools(registry);
    return new ToolExecutor({
      registry,
      policy_engine: policy ?? new PolicyEngine(),
      audit: new AuditLog(),
    });
  }

  it("sin regla de política: DENY (default deny)", async () => {
    const executor = make_executor();
    await expect(executor.execute({ name: "echo", input: { message: "hola" }, ctx: make_ctx() })).rejects.toThrow(FirewallDeniedError);
  });

  it("con regla allow: ejecuta y devuelve resultado", async () => {
    const policy = new PolicyEngine();
    policy.add_rule({ id: "tools", action: "tool.*", effect: "allow" });
    const executor = make_executor(policy);
    const result = (await executor.execute({ name: "echo", input: { message: "hola" }, ctx: make_ctx("org_a") })) as { echoed: string };
    expect(result.echoed).toBe("hola");
  });

  it("dry_run devuelve simulación sin efectos", async () => {
    const policy = new PolicyEngine();
    policy.add_rule({ id: "tools", action: "tool.*", effect: "allow" });
    const executor = make_executor(policy);
    const result = (await executor.execute({ name: "echo", input: { message: "x" }, ctx: make_ctx(), dry_run: true })) as { dry_run: boolean; verdict: string };
    expect(result.dry_run).toBe(true);
    expect(result.verdict).toBe("simulated_no_side_effect");
  });

  it("input inválido => ContractViolationError (422)", async () => {
    const policy = new PolicyEngine();
    policy.add_rule({ id: "tools", action: "tool.*", effect: "allow" });
    const executor = make_executor(policy);
    await expect(executor.execute({ name: "echo", input: { wrong: true }, ctx: make_ctx() })).rejects.toThrow(ContractViolationError);
  });

  it("tool desconocida => not_found", async () => {
    const executor = make_executor(new PolicyEngine());
    await expect(executor.execute({ name: "fantasma", input: {}, ctx: make_ctx() })).rejects.toThrow(NotFoundError);
  });
});

describe("DryRunExecutor directo", () => {
  it("simula con input validado", () => {
    const dry = new DryRunExecutor();
    const tool = create_echo_tool();
    const result = dry.simulate(tool, { message: "hola" }, { ctx: make_ctx() });
    expect(result).toEqual({ dry_run: true, tool: "echo", would_execute: { message: "hola" }, verdict: "simulated_no_side_effect" });
  });
});

describe("Skills", () => {
  it("registry valida estructura y executor corre la skill con tools", async () => {
    const registry = new SkillRegistry();
    expect(() => registry.register({ name: "", version: "1", description: "x", required_tools: [], run: async () => 1 })).toThrow(ValidationError);
    registry.register({
      name: "saludo",
      version: "1.0.0",
      description: "saluda con echo",
      required_tools: ["echo"],
      async run(ctx) {
        const result = (await ctx.tool_executor.execute({ name: "echo", input: { message: String(ctx.inputs["nombre"] ?? "?") } })) as { echoed: string };
        return `skill dice: ${result.echoed}`;
      },
    });
    const runtime = await make_runtime();
    try {
      // La policy del runtime exige regla explícita para tools (default deny).
      (runtime.get_component("policy_engine") as PolicyEngine).add_rule({ id: "tools-skill", action: "tool.*", effect: "allow" });
      const executor = new SkillExecutor(registry, runtime.get_component("tool_executor") as ToolExecutor);
      const result = (await executor.execute("saludo", { nombre: "gemelo" }, make_ctx("org_a"), { principal: { subject: "skill-runner", permissions: ["*"] } })) as string;
      expect(result).toBe("skill dice: gemelo");
    } finally {
      cleanup_runtime(runtime);
    }
  });
});

describe("Capabilities", () => {
  it("7 capacidades semilla registradas y resueltas", async () => {
    const registry = new CapabilityRegistry();
    register_seed_capabilities(registry);
    expect(registry.list().length).toBe(7);
    const runtime = await make_runtime();
    try {
      const resolver = new CapabilityResolver(registry);
      const resolved = resolver.resolve(runtime);
      expect(resolved.map((c) => c.name)).toContain("agent_loop");
    } finally {
      cleanup_runtime(runtime);
    }
  });

  it("timestamp tool responde ISO", async () => {
    const policy = new PolicyEngine();
    policy.add_rule({ id: "tools", action: "tool.*", effect: "allow" });
    const registry = new ToolRegistry();
    registry.register(create_timestamp_tool());
    registry.register(create_noop_tool());
    const executor = new ToolExecutor({ registry, policy_engine: policy, audit: null });
    const result = (await executor.execute({ name: "timestamp", input: {}, ctx: make_ctx() })) as { iso: string };
    expect(new Date(result.iso).toString()).not.toBe("Invalid Date");
  });
});

describe("ToolExecutor dentro del runtime", () => {
  it("describe_tools lista las infra tools", async () => {
    const runtime = await make_runtime();
    try {
      const executor = runtime.get_component("tool_executor") as ToolExecutor;
      const tools = executor.describe_tools();
      expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(["echo", "noop", "timestamp", "status", "health"]));
    } finally {
      cleanup_runtime(runtime);
    }
  });
});
