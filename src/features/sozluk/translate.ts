import { tOf } from "../../lib/i18n";
import type { Language, Mode } from "../../lib/modes";
import type { UiLanguage } from "../../lib/settings";
import { SOZLUK } from "./strings";

export type TranslationLang = Language;

export function translationTarget(lang: TranslationLang, mode: Mode, uiLanguage: UiLanguage): TranslationLang | null {
  if (lang !== mode.learning) return mode.learning;
  if (mode.known !== mode.learning) return mode.known;
  return uiLanguage !== lang ? uiLanguage : null;
}

export const MAX_TRANSLATION = 2000;

const AVAILABILITY_TIMEOUT = 1500;

const STALL_TIMEOUT = 20_000;

export class DeviceStalledError extends Error {}

let hasStalled = false;

export const stalledMessage = () => tOf(SOZLUK).stalled;

export type DeviceAvailability = "available" | "downloadable" | "unavailable";

interface DeviceTranslator {
  translate(text: string): Promise<string>;
}

interface TranslatorOptions {
  sourceLanguage: TranslationLang;
  targetLanguage: TranslationLang;
}

interface TranslatorApi {
  availability(options: TranslatorOptions): Promise<"unavailable" | "downloadable" | "downloading" | "available">;
  create(
    options: TranslatorOptions & { monitor?: (monitor: EventTarget) => void; signal?: AbortSignal },
  ): Promise<DeviceTranslator>;
}

const translatorApi = () => (globalThis as { Translator?: TranslatorApi }).Translator;

export async function deviceAvailability(from: TranslationLang, to: TranslationLang): Promise<DeviceAvailability> {
  const api = translatorApi();
  if (!api || hasStalled) return "unavailable";
  try {
    const availability = await Promise.race([
      api.availability({ sourceLanguage: from, targetLanguage: to }),
      new Promise<"unavailable">((resolve) => setTimeout(() => resolve("unavailable"), AVAILABILITY_TIMEOUT)),
    ]);
    if (availability === "available" || availability === "unavailable") return availability;
    return "downloadable";
  } catch {
    return "unavailable";
  }
}

export const hasDeviceTranslator = () => translatorApi() !== undefined;

export type TranslationRoute = "device" | "download" | "ai" | "links";

export function translationRoute(
  useDevice: boolean,
  availability: DeviceAvailability,
  online: boolean,
): TranslationRoute {
  if (useDevice && availability === "available") return "device";
  if (useDevice && availability === "downloadable" && online) return "download";
  return online ? "ai" : "links";
}

export type TranslatedBy = "device" | "ai";

const translators = new Map<string, Promise<DeviceTranslator>>();
const results = new Map<string, { text: string; by: TranslatedBy }>();

const resultKey = (text: string, from: TranslationLang, to: TranslationLang) => `${from}>${to}\n${text}`;

export const knownTranslation = (text: string, from: TranslationLang, to: TranslationLang) =>
  results.get(resultKey(text, from, to));

function deviceTranslator(
  from: TranslationLang,
  to: TranslationLang,
  onProgress?: (fraction: number) => void,
): Promise<DeviceTranslator> {
  const api = translatorApi();
  if (!api) return Promise.reject(new Error("No on-device translator"));
  const pair = `${from}>${to}`;
  let translator = translators.get(pair);
  if (!translator) {
    const abort = new AbortController();
    let hasMoved = false;
    const created = api.create({
      sourceLanguage: from,
      targetLanguage: to,
      signal: abort.signal,
      monitor: (monitor) =>
        monitor.addEventListener("downloadprogress", (e) => {
          const fraction = e instanceof ProgressEvent ? e.loaded : 0;
          if (fraction > 0) hasMoved = true;
          onProgress?.(fraction);
        }),
    });
    translator = new Promise<DeviceTranslator>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (hasMoved) return;
        hasStalled = true;
        abort.abort();
        reject(new DeviceStalledError());
      }, STALL_TIMEOUT);
      created.then(resolve, reject).finally(() => clearTimeout(timer));
    });
    translators.set(pair, translator);
    translator.catch(() => translators.delete(pair));
  }
  return translator;
}

export async function downloadDeviceModel(
  from: TranslationLang,
  to: TranslationLang,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  await deviceTranslator(from, to, onProgress);
}

export async function translateOnDevice(
  text: string,
  from: TranslationLang,
  to: TranslationLang,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const key = resultKey(text, from, to);
  const known = results.get(key);
  if (known !== undefined) return known.text;
  const result = await (await deviceTranslator(from, to, onProgress)).translate(text);
  results.set(key, { text: result, by: "device" });
  return result;
}

export type AiTranslation = { ok: true; text: string } | { ok: false; message: string; retry: boolean };

export async function translateWithAi(
  text: string,
  from: TranslationLang,
  to: TranslationLang,
  signal?: AbortSignal,
): Promise<AiTranslation> {
  const [{ ask, askErrorMessage, canRetry }, { askAs }] = await Promise.all([
    import("../ai/client"),
    import("../ai/own"),
  ]);
  const answer = await ask("translate", { text, from, to }, { ...(signal && { signal }), ...askAs() });
  if (!answer.ok) return { ok: false, message: askErrorMessage(answer.error), retry: canRetry(answer.error) };
  results.set(resultKey(text, from, to), { text: answer.result.translation, by: "ai" });
  return { ok: true, text: answer.result.translation };
}

export const TRANSLATION_SITES = [
  {
    label: "Google Translate",
    url: (text: string, from: TranslationLang, to: TranslationLang) =>
      `https://translate.google.com/?sl=${from}&tl=${to}&text=${encodeURIComponent(text)}&op=translate`,
  },
  {
    label: "DeepL",
    url: (text: string, from: TranslationLang, to: TranslationLang) =>
      `https://www.deepl.com/translator#${from}/${to}/${encodeURIComponent(text)}`,
  },
] as const;
