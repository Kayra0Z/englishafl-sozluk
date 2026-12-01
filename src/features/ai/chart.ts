import { getCached, putCached } from "../../lib/db";
import { tOf } from "../../lib/i18n";
import { activeMode } from "../../lib/modes";
import { askAs } from "./own";
import { AI } from "./strings";
import { type Chart, type ChartMode, type Pair, TASKS } from "./tasks";

export type ChartResult = { ok: true; chart: Chart } | { ok: false; message: string; retry: boolean };

export const chartKey = (word: string, mode: ChartMode, pair: Pair = activeMode().id) =>
  `ai-chart/${pair === "tr-en" ? "" : `${pair}/`}${mode}/${word.trim().toLowerCase()}`;

export const isEmptyChart = (chart: Chart) => chart.senses.length === 0;

export async function cachedChart(word: string, mode: ChartMode): Promise<Chart | undefined> {
  return (await getCached<Chart>(chartKey(word, mode)))?.entry ?? undefined;
}

async function prebuiltChart(word: string, mode: ChartMode, pair: Pair, signal?: AbortSignal): Promise<Chart | null> {
  const key = word.trim().toLowerCase();
  if (!key || !/^[a-z][a-z '-]*$/.test(key)) return null;
  try {
    const res = await fetch(`/charts/${pair}/${mode}/${encodeURIComponent(key)}.json`, signal ? { signal } : undefined);
    if (!res.ok || !res.headers.get("content-type")?.includes("application/json")) return null;
    const parsed = TASKS.chart.parseOutput(await res.json());
    return parsed && !isEmptyChart(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function loadChart(
  word: string,
  mode: ChartMode,
  fresh = false,
  signal?: AbortSignal,
  exam?: string,
): Promise<ChartResult> {
  const pair = activeMode().id;
  if (!fresh) {
    const cached = await cachedChart(word, mode);
    if (cached) return { ok: true, chart: cached };
    const shipped = await prebuiltChart(word, mode, pair, signal);
    if (shipped) {
      void putCached(chartKey(word, mode, pair), shipped);
      return { ok: true, chart: shipped };
    }
  }
  const { ask, askErrorMessage, canRetry } = await import("./client");
  const answer = await ask(
    "chart",
    { word, mode, pair, ...(mode === "sinav" && exam && { exam }) },
    { ...(signal && { signal }), ...askAs() },
  );
  if (!answer.ok) return { ok: false, message: askErrorMessage(answer.error), retry: canRetry(answer.error) };
  if (isEmptyChart(answer.result)) return { ok: false, message: tOf(AI).noAnalysis, retry: false };
  void putCached(chartKey(word, mode, pair), answer.result);
  return { ok: true, chart: answer.result };
}
