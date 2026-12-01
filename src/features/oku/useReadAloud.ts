import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";
import type { Book, Locator } from "../../lib/db";
import { tOf } from "../../lib/i18n";
import { notify } from "../../lib/platform";
import type { Engine } from "./engine";
import { markSaid, markSpoken } from "./lookup";
import { PageEngine } from "./pages";
import { rangeIn } from "./position";
import { ReadAloud, type ReadAloudState, type Sentence, type SleepTimer, type Span } from "./readAloud";
import { blockAt } from "./readerHooks";
import { READER } from "./strings";

const GLIDE_FROM = 0.42;
const GLIDE_TO = 0.3;

export function useReadAloud({
  book,
  lang,
  page,
  scroller,
  engine,
  view,
  isActive,
}: {
  book: Book;
  lang: string;
  page: RefObject<HTMLElement | null>;
  scroller: RefObject<HTMLElement | null>;
  engine: RefObject<Engine | null>;

  view: unknown;
  isActive: boolean;
}) {
  const aloud = useRef<ReadAloud>(null);
  const spoken = useRef<Sentence | null>(null);
  const [speech, setSpeech] = useState<ReadAloudState>("stopped");
  const [sleep, setSleep] = useState<SleepTimer>("off");

  const said = useRef<Span | null>(null);

  const markSentence = (s: Sentence | null) => {
    const element = s && blockAt(page.current, s.locator);
    const range = s && element ? rangeIn(element, s.locator.offset, s.end) : null;
    markSpoken(range);
    markWord(s, s ? said.current : null);
    return range;
  };

  const markWord = (s: Sentence | null, word: Span | null) => {
    const element = s && word && blockAt(page.current, s.locator);
    if (!s || !word || !element) {
      markSaid(null, null);
      return null;
    }
    const base = s.locator.offset;
    const range = rangeIn(element, base + word.start, base + word.end);
    markSaid(rangeIn(element, base, base + word.end), range);
    return range;
  };

  const followWord = useEffectEvent((s: Sentence, word: Span | null) => {
    if (spoken.current !== s) return;
    said.current = word;
    const range = markWord(s, word);
    const element = scroller.current;
    const reader = engine.current;
    const box = range?.getClientRects()[0];
    if (!element || !reader || !box) return;
    const frame = element.getBoundingClientRect();
    if (reader instanceof PageEngine) {
      if (box.left >= frame.right) reader.turn(1);
      return;
    }
    const line = box.top - frame.top;
    if (line > frame.height * GLIDE_FROM && line < frame.height) {
      const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
      element.scrollBy({ top: line - frame.height * GLIDE_TO, behavior: smooth ? "smooth" : "instant" });
    }
  });

  useEffect(() => {
    const element = scroller.current;
    if (!element || speech === "stopped") return;
    element.dataset.aloud = "";
    return () => {
      delete element.dataset.aloud;
    };
  }, [speech, scroller]);

  const followSentence = useEffectEvent((s: Sentence | null) => {
    spoken.current = s;
    said.current = null;
    const range = markSentence(s);
    const element = scroller.current;
    const reader = engine.current;
    if (!s || !element || !reader) return;
    const box = range?.getClientRects()[0];
    const frame = element.getBoundingClientRect();

    const isShown = box && box.left >= frame.left && box.right <= frame.right && box.top >= frame.top;
    if (isShown && box.bottom <= frame.bottom - frame.height / 4) return;
    void reader.jump(s.locator).then(() => {
      if (spoken.current === s) markSentence(s);
    });
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    markSentence(spoken.current);
  }, [view]);

  useEffect(() => {
    if (!isActive) aloud.current?.stop();
  }, [isActive]);
  useEffect(() => {
    const wake = () => {
      if (document.visibilityState === "visible") aloud.current?.wake();
    };
    document.addEventListener("visibilitychange", wake);
    return () => document.removeEventListener("visibilitychange", wake);
  }, []);
  useEffect(() => () => aloud.current?.stop(), []);

  const play = (from: Locator) => {
    aloud.current ??= new ReadAloud(book, lang, {
      sentence: (s) => followSentence(s),
      state: (state) => {
        setSpeech(state);
        if (state === "stopped") setSleep("off");
      },
      failed: () => notify(tOf(READER).readingStopped),
      word: (s, word) => followWord(s, word),
    });
    aloud.current.play(from).catch(() => notify(tOf(READER).readFailed));
  };

  const setSleepTimer = (timer: SleepTimer) => {
    setSleep(timer);
    aloud.current?.sleep(timer);
  };

  return { aloud, speech, sleep, play, setSleepTimer };
}
