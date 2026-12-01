import { type Locator, loadSections } from "../../lib/db";
import { useSettings } from "../../lib/settings";
import { chooseVoice } from "../sozluk/speech";
import { sentenceIn } from "./lookup";
import { type Block, blockText, type TocEntry } from "./model";

export interface Sentence {
  locator: Locator;
  end: number;
  text: string;
}

const READ = new Set<Block["type"]>(["heading", "paragraph", "quote", "listItem"]);

export function sentencesIn(text: string, lang: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let at = 0;
  while (at < text.length) {
    while (at < text.length && /\s/.test(text.charAt(at))) at++;
    const sentence = at < text.length ? sentenceIn(text, at, lang) : null;
    if (!sentence || sentence.end <= at) break;
    out.push(sentence);
    at = sentence.end;
  }
  return out;
}

export function sentencesFrom(
  blocks: Block[],
  section: number,
  lang: string,
  from: { block: number; offset: number } = { block: 0, offset: 0 },
): Sentence[] {
  const out: Sentence[] = [];
  for (let block = from.block; block < blocks.length; block++) {
    const value = blocks[block];
    if (!value || !READ.has(value.type)) continue;
    const text = blockText(value);
    for (const { start, end } of sentencesIn(text, lang)) {
      if (block === from.block && end <= from.offset) continue;

      const spoken = text.slice(start, end).replace(/\s/g, " ");
      if (/\p{L}|\p{N}/u.test(spoken)) out.push({ locator: { section, block, offset: start }, end, text: spoken });
    }
  }
  return out;
}

const isBefore = (a: Locator, b: Locator) =>
  a.section < b.section ||
  (a.section === b.section && (a.block < b.block || (a.block === b.block && a.offset < b.offset)));

export function nextChapterStart(toc: TocEntry[], at: Locator): Locator | undefined {
  return toc.find((entry) => isBefore(at, entry.locator))?.locator;
}

const START_TIMEOUT = 1500;
const CHARS_PER_SECOND = 14;
const PAUSE_COMMA = 180;
const PAUSE_STOP = 320;

export interface Span {
  start: number;
  end: number;
}

export function wordsIn(text: string): Span[] {
  return [...text.matchAll(/\S+/g)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
}

export function wordAt(words: readonly Span[], charIndex: number, charLength?: number): Span | null {
  const around = words.find((w) => charIndex >= w.start && charIndex < w.end);
  if (around) return around;
  if (charLength) return { start: charIndex, end: charIndex + charLength };
  return words.find((w) => w.start >= charIndex) ?? null;
}

export function wordTimings(words: readonly Span[], text: string, rate: number): number[] {
  const perChar = 1000 / (CHARS_PER_SECOND * Math.max(0.25, rate));
  const out: number[] = [];
  let at = 0;
  for (const word of words) {
    out.push(Math.round(at));
    const last = text.charAt(word.end - 1);
    const rest = /[.!?…—–]/.test(last) ? PAUSE_STOP : /[,;:]/.test(last) ? PAUSE_COMMA : 0;
    at += (word.end - word.start + 1) * perChar + rest / Math.max(0.25, rate);
  }
  return out;
}

export const canReadAloud = () => typeof window !== "undefined" && "speechSynthesis" in window;

export function voicesFor(lang: string): SpeechSynthesisVoice[] {
  if (!canReadAloud()) return [];
  return speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(lang))
    .sort((a, b) => Number(b.default) - Number(a.default) || a.name.localeCompare(b.name, "tr"));
}

export type ReadAloudState = "playing" | "paused" | "stopped";

export type SleepTimer = "off" | "chapter" | 15 | 30 | 60;

interface Callbacks {
  sentence: (sentence: Sentence | null) => void;
  state: (state: ReadAloudState) => void;

  failed: () => void;

  word: (sentence: Sentence, word: Span | null) => void;
}

export class ReadAloud {
  private readonly book: { id: number; sectionCount: number; toc: TocEntry[] };
  private readonly lang: string;
  private readonly on: Callbacks;
  private queue: Sentence[] = [];
  private index = 0;
  private section = 0;

  private run = 0;

  private utterance: SpeechSynthesisUtterance | null = null;
  private state: ReadAloudState = "stopped";
  private stopAt: Locator | undefined;
  private sleepTimer = 0;

  private hasWordEvents = false;
  private wordTimer = 0;

  constructor(book: ReadAloud["book"], lang: string, on: Callbacks) {
    this.book = book;
    this.lang = lang;
    this.on = on;
  }

  get current(): Sentence | undefined {
    return this.queue[this.index];
  }

  async play(from: Locator): Promise<void> {
    const run = ++this.run;
    speechSynthesis.cancel();
    const loaded = await this.load(from.section, from);
    if (run !== this.run) return;
    if (!loaded) {
      this.stop();
      return;
    }
    this.setState("playing");
    this.speak();
  }

  pause(): void {
    if (this.state !== "playing") return;
    this.run++;
    clearTimeout(this.wordTimer);
    speechSynthesis.cancel();
    this.setState("paused");
  }

  resume(): void {
    if (this.state !== "paused") return;
    this.run++;
    this.setState("playing");
    this.speak();
  }

  wake(): void {
    if (this.state !== "playing" || speechSynthesis.speaking || speechSynthesis.pending) return;
    this.run++;
    this.speak();
  }

  step(delta: 1 | -1): void {
    if (this.state === "stopped") return;
    const index = this.index + delta;
    if (index < 0) return;
    this.run++;
    clearTimeout(this.wordTimer);
    speechSynthesis.cancel();
    this.index = index;
    if (this.state === "playing") this.speak();
    else this.on.sentence(this.current ?? null);
  }

  stop(): void {
    this.run++;
    clearTimeout(this.wordTimer);
    if (canReadAloud()) speechSynthesis.cancel();
    clearTimeout(this.sleepTimer);
    this.stopAt = undefined;
    this.queue = [];
    if (this.utterance) this.utterance.onend = null;
    this.utterance = null;
    this.setState("stopped");
    this.on.sentence(null);
  }

  sleep(timer: SleepTimer): void {
    clearTimeout(this.sleepTimer);
    this.stopAt = undefined;
    const at = this.current?.locator;
    if (timer === "chapter") this.stopAt = at && nextChapterStart(this.book.toc, at);
    else if (timer !== "off") this.sleepTimer = window.setTimeout(() => this.stop(), timer * 60_000);
  }

  private async load(section: number, from?: Locator): Promise<boolean> {
    for (let s = section; s < this.book.sectionCount; s++) {
      const [row] = await loadSections(this.book.id, [s]);
      const sentences = row ? sentencesFrom(row.blocks, s, this.lang, s === from?.section ? from : undefined) : [];
      if (sentences.length > 0) {
        this.queue = sentences;
        this.index = 0;
        this.section = s;
        return true;
      }
    }
    return false;
  }

  private speak(isRetry = false): void {
    const sentence = this.current;
    const run = this.run;
    if (!sentence) {
      void this.load(this.section + 1).then(
        (loaded) => {
          if (run !== this.run) return;
          if (loaded) this.speak();
          else this.stop();
        },
        () => {
          if (run === this.run) this.fail();
        },
      );
      return;
    }
    if (this.stopAt && !isBefore(sentence.locator, this.stopAt)) {
      this.stop();
      return;
    }
    const { accent, readerSpeechRate, readerVoice } = useSettings.getState();
    const utterance = new SpeechSynthesisUtterance(sentence.text);
    utterance.rate = readerSpeechRate;
    chooseVoice(utterance, this.lang, { accent, preferred: readerVoice });
    utterance.onend = () => {
      if (run !== this.run) return;
      this.index++;
      this.speak();
    };
    utterance.onerror = (e) => {
      if (run !== this.run || e.error === "interrupted" || e.error === "canceled") return;
      this.fail();
    };
    this.utterance = utterance;
    this.on.sentence(sentence);
    this.on.word(sentence, null);
    clearTimeout(this.wordTimer);
    const words = wordsIn(sentence.text);
    utterance.onboundary = (e) => {
      if (run !== this.run || e.name !== "word") return;
      this.hasWordEvents = true;
      clearTimeout(this.wordTimer);
      this.on.word(sentence, wordAt(words, e.charIndex, e.charLength));
    };
    speechSynthesis.speak(utterance);

    let hasStarted = false;
    utterance.onstart = () => {
      hasStarted = true;
      if (!this.hasWordEvents) this.timeWords(sentence, words, run, readerSpeechRate);
    };
    if (!isRetry) {
      setTimeout(() => {
        if (hasStarted || run !== this.run || this.utterance !== utterance || this.state !== "playing") return;
        speechSynthesis.cancel();
        this.run++;
        this.speak(true);
      }, START_TIMEOUT);
    }
  }

  private timeWords(sentence: Sentence, words: Span[], run: number, rate: number) {
    const timings = wordTimings(words, sentence.text, rate);
    const started = performance.now();
    const next = (i: number) => {
      const word = words[i];
      const at = timings[i];
      if (!word || at === undefined || run !== this.run || this.hasWordEvents) return;
      this.wordTimer = window.setTimeout(
        () => {
          if (run !== this.run || this.hasWordEvents) return;
          this.on.word(sentence, word);
          next(i + 1);
        },
        Math.max(0, at - (performance.now() - started)),
      );
    };
    next(0);
  }

  private fail() {
    this.stop();
    this.on.failed();
  }

  private setState(state: ReadAloudState) {
    this.state = state;
    this.on.state(state);
  }
}
