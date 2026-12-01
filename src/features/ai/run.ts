import { type Credentials, type Provider, ProviderError } from "./providers.js";
import { TASKS, type TaskMap, type TaskName } from "./tasks.js";

export type AiError = "invalid" | "forbidden" | "rate-limited" | "quota" | "auth" | "unavailable";

export type AiResult<T> = { ok: true; result: T } | { ok: false; error: AiError };

export interface ProviderSlot extends Credentials {
  provider: Provider;
}

export async function runTask<N extends TaskName>(
  name: N,
  rawInput: unknown,
  slots: readonly ProviderSlot[],
  options: { signal?: AbortSignal; fetcher?: typeof fetch } = {},
): Promise<AiResult<TaskMap[N]["output"]>> {
  const task = TASKS[name];
  const input = task.parseInput(rawInput);
  if (input === null) return { ok: false, error: "invalid" };
  let error: AiError = "unavailable";
  for (const { provider, key, model } of slots) {
    try {
      const raw = await provider.complete(
        {
          messages: task.messages(input),
          schema: task.schema,
          schemaName: name,
          maxTokens: task.maxTokens,
          ...(options.signal && { signal: options.signal }),
        },
        { key, ...(model && { model }) },
        options.fetcher,
      );
      const result = task.parseOutput(raw);
      if (result !== null) return { ok: true, result };
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      if (e.kind === "quota") error = "quota";
      else if (e.kind === "auth" && error !== "quota") error = "auth";
    }
    if (options.signal?.aborted) break;
  }
  return { ok: false, error };
}
