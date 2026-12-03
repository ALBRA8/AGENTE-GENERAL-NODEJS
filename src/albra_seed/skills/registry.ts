/**
 * SkillRegistry + SkillValidator + SkillExecutor (fase 1 compacta).
 */

import { ValidationError } from "../core/errors.ts";
import type { RunContext } from "../core/types.ts";
import type { ToolExecutor } from "../tools/executor.ts";
import type { SkillContract, SkillContext } from "./contract.ts";

export class SkillValidator {
  /** Validación estructural de un SkillContract. */
  validate(skill: SkillContract): { ok: boolean; errors: string[] } {
    const errors: string[] = [];
    if (!skill.name || skill.name.includes(" ")) errors.push("nombre inválido");
    if (!skill.version) errors.push("versión ausente");
    if (!skill.description) errors.push("descripción ausente");
    if (!Array.isArray(skill.required_tools)) errors.push("required_tools debe ser lista");
    if (typeof skill.run !== "function") errors.push("run debe ser función");
    return { ok: errors.length === 0, errors };
  }
}

export class SkillRegistry {
  private skills = new Map<string, SkillContract>();
  private readonly validator = new SkillValidator();

  register(skill: SkillContract): void {
    const result = this.validator.validate(skill);
    if (!result.ok) {
      throw new ValidationError(`skill inválida: ${skill.name}`, result.errors);
    }
    this.skills.set(skill.name, skill);
  }

  get(name: string): SkillContract | null {
    return this.skills.get(name) ?? null;
  }

  names(): string[] {
    return [...this.skills.keys()].sort();
  }
}

export class SkillExecutor {
  private readonly registry: SkillRegistry;
  private readonly tool_executor: ToolExecutor;

  constructor(registry: SkillRegistry, tool_executor: ToolExecutor) {
    this.registry = registry;
    this.tool_executor = tool_executor;
  }

  async execute(
    name: string,
    inputs: Record<string, unknown>,
    run_ctx: RunContext,
    opts?: { principal?: { subject: string; permissions: string[] }; dry_run?: boolean },
  ): Promise<unknown> {
    const skill = this.registry.get(name);
    if (!skill) {
      throw new ValidationError(`skill no registrada: ${name}`, { name });
    }
    const ctx: SkillContext = {
      tool_executor: {
        execute: async (call) =>
          this.tool_executor.execute({
            name: call.name,
            input: call.input,
            ctx: run_ctx,
            principal: opts?.principal,
            dry_run: call.dry_run ?? opts?.dry_run,
          }),
      },
      run_ctx,
      inputs,
    };
    return skill.run(ctx);
  }
}
