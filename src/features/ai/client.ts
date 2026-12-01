import { tOf } from "../../lib/i18n";
import { PROVIDERS } from "./providers.js";
import { type AiError, runTask } from "./run.js";
import { AI } from "./strings";
import { TASKS, type TaskMap, type TaskName } from "./tasks.js";

export type AskError = AiError | "offline" | "own-quota";

export type AskResult<T> = { ok: true; result: T } | { ok: false; error: AskError };

export interface AskOptions {
  signal?: AbortSignal;
  own?: { provider: string; key: string; model?: string };
  fetcher?: typeof fetch;
}

const isAiError = (v: unknown): v is AiError =>
  v === "invalid" || v === "forbidden" || v === "rate-limited" || v === "quota" || v === "auth" || v === "unavailable";

export async function ask<N extends TaskName>(
  task: N,
  input: TaskMap[N]["input"],
  { signal, own, fetcher = fetch }: AskOptions = {},
): Promise<AskResult<TaskMap[N]["output"]>> {
  const pass = { fetcher, ...(signal && { signal }) };
  if (own) {
    const provider = PROVIDERS[own.provider];
    if (!provider) return { ok: false, error: "unavailable" };
    const slot = { provider, key: own.key, ...(own.model && { model: own.model }) };
    const result = await runTask(task, input, [slot], pass);
    return !result.ok && result.error === "quota" ? { ok: false, error: "own-quota" } : orOffline(result);
  }
  let response: Response;
  try {
    response = await fetcher("/api/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ task, ...input }),
      ...(signal && { signal }),
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    return orOffline({ ok: false, error: "unavailable" });
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, error: "unavailable" };
  }
  const { result, error } = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  if (!response.ok) return { ok: false, error: isAiError(error) ? error : "unavailable" };
  const checked = TASKS[task].parseOutput(result);
  return checked === null ? { ok: false, error: "unavailable" } : { ok: true, result: checked };
}

function orOffline<T>(result: AskResult<T>): AskResult<T> {
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  return !result.ok && result.error === "unavailable" && offline ? { ok: false, error: "offline" } : result;
}

export const askErrorMessage = (error: AskError): string => tOf(AI).errors[error];
export const canRetry = (error: AskError): boolean => error !== "invalid" && error !== "forbidden" && error !== "auth";
