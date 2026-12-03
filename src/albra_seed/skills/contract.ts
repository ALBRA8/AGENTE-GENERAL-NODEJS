/**
 * SkillContract — procedimientos de dominio que usan tools.
 * Las skills de especialización implementan esta interfaz SIN tocar la semilla.
 */

export interface SkillContext {
  tool_executor: {
    execute(call: { name: string; input: unknown; dry_run?: boolean }): Promise<unknown>;
  };
  run_ctx: unknown;
  inputs: Record<string, unknown>;
}

export interface SkillContract {
  name: string;
  version: string;
  description: string;
  required_tools: string[];
  run(ctx: SkillContext): Promise<unknown>;
}
