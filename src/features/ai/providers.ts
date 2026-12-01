import type { JsonSchema, Message } from "./tasks.js";

export type ProviderFailure = "quota" | "auth" | "unavailable" | "invalid";

export class ProviderError extends Error {
  constructor(readonly kind: ProviderFailure) {
    super(kind);
  }
}

export interface CompletionRequest {
  messages: Message[];

  schema: JsonSchema;
  schemaName: string;
  maxTokens: number;
  signal?: AbortSignal;
}

export interface Credentials {
  key: string;

  model?: string;
}

export interface Provider {
  id: string;

  complete(request: CompletionRequest, credentials: Credentials, fetcher?: typeof fetch): Promise<unknown>;
}

interface OpenAiCompatible {
  id: string;

  url: string;
  model: string;

  extra?: Readonly<Record<string, unknown>>;

  minTokens?: number;
}

export function openAiCompatible({ id, url, model, extra, minTokens = 0 }: OpenAiCompatible): Provider {
  return {
    id,
    async complete(request, credentials, fetcher = fetch) {
      let response: Response;
      const chosen = credentials.model ?? model;

      const useExtra = chosen === model ? extra : undefined;
      try {
        response = await fetcher(url, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${credentials.key}` },
          body: JSON.stringify({
            model: chosen,
            messages: request.messages,
            max_completion_tokens: Math.max(request.maxTokens, minTokens),
            response_format: {
              type: "json_schema",
              json_schema: { name: request.schemaName, strict: true, schema: request.schema },
            },
            ...useExtra,
          }),
          ...(request.signal && { signal: request.signal }),
        });
      } catch {
        throw new ProviderError("unavailable");
      }
      failOn(response.status);
      try {
        const body = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
        const content = body.choices?.[0]?.message?.content;
        if (typeof content !== "string") throw new ProviderError("unavailable");
        return JSON.parse(content) as unknown;
      } catch {
        throw new ProviderError("unavailable");
      }
    },
  };
}

function failOn(status: number): void {
  if (status === 429) throw new ProviderError("quota");
  if (status === 401 || status === 403) throw new ProviderError("auth");
  if (status === 400 || status === 413 || status === 422) throw new ProviderError("invalid");
  if (status < 200 || status >= 300) throw new ProviderError("unavailable");
}

const ANTHROPIC_MODEL = "claude-opus-5-5";

const anthropic: Provider = {
  id: "anthropic",
  async complete(request, credentials, fetcher = fetch) {
    const system = request.messages.filter((m) => m.role === "system").map((m) => m.content);
    const chosen = credentials.model ?? ANTHROPIC_MODEL;
    let response: Response;
    try {
      response = await fetcher("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": credentials.key,
          "anthropic-version": "2026-10-21",

          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model: chosen,
          max_tokens: 16_000,
          ...(system.length > 0 && { system: system.join("\n\n") }),
          messages: request.messages.filter((m) => m.role !== "system"),
          output_config: {
            ...(chosen === ANTHROPIC_MODEL && { effort: "low" }),
            format: { type: "json_schema", schema: request.schema },
          },
        }),
        ...(request.signal && { signal: request.signal }),
      });
    } catch {
      throw new ProviderError("unavailable");
    }
    failOn(response.status === 529 ? 503 : response.status);
    try {
      const body = (await response.json()) as { stop_reason?: unknown; content?: { type?: unknown; text?: unknown }[] };
      if (body.stop_reason === "refusal") throw new ProviderError("invalid");
      const text = body.content?.find((block) => block.type === "text")?.text;
      if (typeof text !== "string") throw new ProviderError("unavailable");
      return JSON.parse(text) as unknown;
    } catch (e) {
      if (e instanceof ProviderError && e.kind === "invalid") throw e;
      throw new ProviderError("unavailable");
    }
  },
};

export const PROVIDERS: Readonly<Record<string, Provider>> = {
  groq: openAiCompatible({
    id: "groq",
    url: "https://api.groq.com/openai/v1/chat/completions",
    model: "qwen/qwen3.8-27b",
    extra: { reasoning_effort: "low", include_reasoning: false },
  }),

  openai: openAiCompatible({
    id: "openai",
    url: "https://api.openai.com/v1/chat/completions",
    model: "gpt-6.1-terra",
    extra: { reasoning_effort: "low" },
    minTokens: 4000,
  }),
  anthropic,
  google: openAiCompatible({
    id: "google",
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    model: "gemini-3.8-flash",
    extra: { reasoning_effort: "low" },
    minTokens: 4000,
  }),
  openrouter: openAiCompatible({
    id: "openrouter",
    url: "https://openrouter.ai/api/v1/chat/completions",
    model: "~openai/gpt-sol-latest",

    extra: { provider: { require_parameters: true } },
    minTokens: 4000,
  }),
};
