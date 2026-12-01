import { create } from "zustand";
import { getCached, putCached } from "../../lib/db";
import { tOf } from "../../lib/i18n";
import { activeMode, type Language } from "../../lib/modes";
import { type Accent, useSettings } from "../../lib/settings";
import { type CommonsPage, commonsQuery, type Recordings, recordingsFrom, retryDelay } from "./commons";
import { SOZLUK } from "./strings";

export const accentLabel = (accent: Accent): string =>
  accent === "en-GB" ? tOf(SOZLUK).accentUk : tOf(SOZLUK).accentUs;

const tagOf = (voice: SpeechSynthesisVoice) => voice.lang.replace("_", "-");

export function chooseVoice(
  utterance: SpeechSynthesisUtterance,
  lang: string,
  { accent, preferred }: { accent: Accent; preferred?: string },
): void {
  const tag = lang === "tr" ? "tr-TR" : lang === "de" ? "de-DE" : accent;
  const voices = speechSynthesis.getVoices();
  const speaks = (v: SpeechSynthesisVoice) => tagOf(v).toLowerCase().startsWith(lang);
  const voice =
    voices.find((v) => v.voiceURI === preferred && speaks(v)) ??
    voices.find((v) => tagOf(v) === tag && v.localService) ??
    voices.find((v) => tagOf(v) === tag) ??
    voices.find(speaks);
  utterance.lang = voice ? tagOf(voice) : tag;
  if (voice) utterance.voice = voice;
}

type Found = { status: "loading" } | { status: "ready"; recordings: Recordings };

const useFound = create<Record<string, Found>>(() => ({}));
const keyOf = (word: string) => word.trim().toLowerCase();
const urlFor = (recordings: Recordings | undefined, accent: Accent) =>
  accent === "en-GB" ? recordings?.uk : recordings?.us;

export function useRecording(word: string, accent: Accent): "recording" | "voice" | "loading" {
  const found = useFound((s) => s[keyOf(word)]);
  if (found?.status === "loading") return "loading";
  return urlFor(found?.recordings, accent) ? "recording" : "voice";
}

async function fetchRecordings(word: string): Promise<Recordings> {
  for (let attempt = 0; ; attempt++) {
    let retryAfter: string | null = null;
    try {
      const response = await fetch(commonsQuery(word));
      if (response.ok) {
        const data = (await response.json()) as { query?: { pages?: CommonsPage[] } };
        return recordingsFrom(data.query?.pages ?? [], word, activeMode().learning);
      }
      if (response.status !== 429 && response.status < 500) return {};
      retryAfter = response.headers.get("retry-after");
    } catch {}
    const delay = retryDelay(attempt, retryAfter);
    if (delay === null || !navigator.onLine) throw new Error("wiktionary: unreachable");
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

const players = new Map<string, HTMLAudioElement>();
const MAX_PLAYERS = 24;

function preload(url: string): void {
  if (players.has(url)) return;
  const player = new Audio();
  player.preload = "auto";
  player.addEventListener("error", () => forgetRecording(url), { once: true });
  player.src = url;
  players.set(url, player);
  for (const old of players.keys()) {
    if (players.size <= MAX_PLAYERS) break;
    players.delete(old);
  }
}

function forgetRecording(url: string): void {
  players.delete(url);
  useFound.setState((all) => {
    const next = { ...all };
    for (const [key, found] of Object.entries(all)) {
      if (found.status !== "ready") continue;
      const { us, uk } = found.recordings;
      if (us === url || uk === url) {
        next[key] = {
          status: "ready",
          recordings: { us: us === url ? undefined : us, uk: uk === url ? undefined : uk },
        };
      }
    }
    return next;
  });
}

const waiting = new Set<string>();

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    const words = [...waiting];
    waiting.clear();
    for (const word of words) preparePronunciation(word);
  });
}

const RECORDING_TTL = 30 * 24 * 60 * 60 * 1000;
const cacheKeyOf = (key: string) => `commons/${activeMode().learning}/${key}`;

export function preparePronunciation(word: string): void {
  const key = keyOf(word);
  if (!key || useFound.getState()[key]) return;
  useFound.setState({ [key]: { status: "loading" } });
  const cacheKey = cacheKeyOf(key);
  const load = async () => {
    const cached = await getCached<Recordings>(cacheKey).catch(() => undefined);
    if (cached && Date.now() - cached.at < RECORDING_TTL) {
      return cached.entry ?? {};
    }
    if (!navigator.onLine) {
      waiting.add(word.trim());
      throw new Error("offline");
    }
    const recordings = await fetchRecordings(word.trim());
    void putCached(cacheKey, recordings).catch(() => undefined);
    return recordings;
  };
  load().then(
    (recordings) => {
      useFound.setState({ [key]: { status: "ready", recordings } });
      for (const url of [recordings.us, recordings.uk]) if (url) preload(url);
    },
    () => {
      useFound.setState(({ [key]: _, ...rest }) => rest, true);
      waiting.add(word.trim());
    },
  );
}

let playing: HTMLAudioElement | undefined;

function playRecording(word: string, accent: Accent, slow: boolean): boolean {
  const found = useFound.getState()[keyOf(word)];
  const url = urlFor(found?.status === "ready" ? found.recordings : undefined, accent);
  if (!url) return false;
  playing?.pause();
  const player = players.get(url) ?? new Audio(url);
  player.currentTime = 0;
  player.playbackRate = slow ? 0.7 : 1;
  playing = player;
  player.play().catch(() => speakWithDevice(word, accent, slow));
  return true;
}

const LOOKUP_WAIT = 1200;

function speakWithDevice(word: string, accent: Accent, slow: boolean): void {
  if (!("speechSynthesis" in window)) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(word);
  utterance.rate = slow ? 0.55 : 0.9;
  chooseVoice(utterance, activeMode().learning, { accent });
  synth.speak(utterance);
}

export function speakText(text: string, lang: Language): void {
  if (!("speechSynthesis" in window)) return;
  const synth = window.speechSynthesis;
  const { accent, readerVoice, readerSpeechRate } = useSettings.getState();
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = readerSpeechRate;
  chooseVoice(utterance, lang, { accent, preferred: readerVoice });
  synth.speak(utterance);
}

export function pronounce(
  word: string,
  accent: Accent = useSettings.getState().accent,
  { slow = false }: { slow?: boolean } = {},
): void {
  preparePronunciation(word);
  const key = keyOf(word);
  const canWait = navigator.userActivation !== undefined;
  if (useFound.getState()[key]?.status !== "loading" || !canWait) {
    if (!playRecording(word, accent, slow)) speakWithDevice(word, accent, slow);
    return;
  }
  const started = performance.now();
  const unsubscribe = useFound.subscribe((all) => {
    if (all[key]?.status === "loading") return;
    unsubscribe();
    clearTimeout(timer);
    if (performance.now() - started > LOOKUP_WAIT) return;
    if (!navigator.userActivation?.isActive || !playRecording(word, accent, slow)) speakWithDevice(word, accent, slow);
  });
  const timer = setTimeout(() => {
    unsubscribe();
    speakWithDevice(word, accent, slow);
  }, LOOKUP_WAIT);
}
