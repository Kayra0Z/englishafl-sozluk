import { getCached, putCached } from "../../lib/db";
import { activeMode } from "../../lib/modes";
import { askAs } from "./own";
import type { Sense } from "./tasks";

export type SenseResult = { ok: true; sense: Sense } | { ok: false; message: string; retry: boolean };

function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export const senseKey = (word: string, sentence: string, pair = activeMode().id) =>
  `ai-sense/${pair === "tr-en" ? "" : `${pair}/`}${word.trim().toLowerCase()}/${hash(sentence.trim())}`;

export async function cachedSense(word: string, sentence: string): Promise<Sense | undefined> {
  return (await getCached<Sense>(senseKey(word, sentence)))?.entry ?? undefined;
}

export async function loadSense(word: string, sentence: string, signal?: AbortSignal): Promise<SenseResult> {
  const cached = await cachedSense(word, sentence);
  if (cached) return { ok: true, sense: cached };
  const { ask, askErrorMessage, canRetry } = await import("./client");
  const pair = activeMode().id;
  const answer = await ask("sense", { word, sentence, pair }, { ...(signal && { signal }), ...askAs() });
  if (!answer.ok) return { ok: false, message: askErrorMessage(answer.error), retry: canRetry(answer.error) };
  void putCached(senseKey(word, sentence, pair), answer.result);
  return { ok: true, sense: answer.result };
}
