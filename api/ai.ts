import { PROVIDERS } from "../src/features/ai/providers.js";
import { type AiError, type ProviderSlot, runTask } from "../src/features/ai/run.js";
import { isTaskName, TASKS } from "../src/features/ai/tasks.js";
import { clientAddress, createLimiter, isSameSite } from "./_guard.js";

const MAX_BODY = 8000;
const TIMEOUT = 25_000;
const STATUS: Record<AiError, number> = {
  invalid: 400,
  forbidden: 403,
  "rate-limited": 429,
  quota: 503,
  auth: 503,
  unavailable: 503,
};

const perMinute = createLimiter(10, 60_000);
const perDay = createLimiter(150, 86_400_000);

export function envSlots(env: Readonly<Record<string, string | undefined>>): ProviderSlot[] {
  const ids = (env.AI_PROVIDERS ?? "groq").split(",").map((id) => id.trim().toLowerCase());
  return ids.flatMap((id): ProviderSlot[] => {
    const provider = PROVIDERS[id];
    const key = env[`${id.toUpperCase()}_API_KEY`];
    const model = env[`${id.toUpperCase()}_MODEL`];
    return provider && key ? [{ provider, key, ...(model && { model }) }] : [];
  });
}

export async function POST(request: Request): Promise<Response> {
  if (!isSameSite(request)) return fail("forbidden");
  const address = clientAddress(request);
  const burst = perMinute.allow(address);
  if (!perDay.allow(address) || !burst) return fail("rate-limited");

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return fail("invalid");
    body = JSON.parse(text);
  } catch {
    return fail("invalid");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return fail("invalid");
  const { task, ...input } = body as Record<string, unknown>;
  if (!isTaskName(task)) return fail("invalid");
  if (TASKS[task].parseInput(input) === null) return fail("invalid");

  const outcome = await runTask(task, input, envSlots(process.env), { signal: AbortSignal.timeout(TIMEOUT) });
  if (!outcome.ok) return fail(outcome.error === "auth" ? "unavailable" : outcome.error);
  return Response.json({ result: outcome.result }, { headers: { "cache-control": "no-store" } });
}

function fail(error: AiError): Response {
  return Response.json({ error }, { status: STATUS[error], headers: { "cache-control": "no-store" } });
}
