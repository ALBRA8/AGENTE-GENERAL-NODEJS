/**
 * OpenAICompatibleProvider — proveedor externo genérico compatible con la
 * API /chat/completions de OpenAI. La llamada de red es fetch nativo de Node
 * (cero dependencias). El constructor es PEREZOSO: sin api_key lanza
 * ProviderUnavailableError y el router cae a Mock.
 */

import { require_api_key, require_base_url, BaseLLMProvider } from "./base.ts";
import type { ProviderCompletion, ProviderRequest } from "./base.ts";
import { SeedError } from "../core/errors.ts";

export interface OpenAICompatibleOptions {
  name: string;
  base_url: string | null | undefined;
  api_key: string | null | undefined;
  model?: string;
  timeout_ms?: number;
}

interface ChatCompletionWire {
  choices?: { message?: { content?: string | null } }[];
  usage?: Record<string, unknown>;
}

export class OpenAICompatibleProvider extends BaseLLMProvider {
  readonly name: string;
  readonly is_mock = false;
  readonly is_external = true;
  readonly base_url: string;
  readonly api_key: string;
  readonly model: string;
  readonly timeout_ms: number;

  constructor(opts: OpenAICompatibleOptions) {
    super();
    this.name = opts.name;
    this.base_url = require_base_url(opts.base_url, opts.name);
    this.api_key = require_api_key(opts.api_key, opts.name);
    this.model = opts.model ?? "gpt-4o-mini";
    this.timeout_ms = opts.timeout_ms ?? 60000;
  }

  async health(): Promise<boolean> {
    // Honestidad: la presencia de credenciales NO prueba conectividad.
    // health() refleja configuración, el status queda EXTERNAL_DEPENDENCY.
    return true;
  }

  async complete(req: ProviderRequest): Promise<ProviderCompletion> {
    const model = req.model ?? this.model;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout_ms);
    try {
      const response = await fetch(`${this.base_url}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.api_key}`,
        },
        body: JSON.stringify({
          model,
          messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
          temperature: req.temperature,
          max_tokens: req.max_tokens,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new SeedError("provider_http_error", `proveedor ${this.name} respondió ${response.status}`, {
          status: response.status,
          provider: this.name,
        });
      }
      const wire = (await response.json()) as ChatCompletionWire;
      const content = wire.choices?.[0]?.message?.content ?? "";
      return {
        content,
        provider: this.name,
        model,
        usage: wire.usage,
      };
    } catch (error) {
      if (error instanceof SeedError) throw error;
      throw new SeedError("provider_network_error", `fallo de red con proveedor ${this.name}`, {
        cause: error instanceof Error ? error.message : String(error),
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
