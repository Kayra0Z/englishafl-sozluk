import { type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { forgetBook, rememberBook } from "../../app/resume";
import { setReaderTheme } from "../../app/theme";
import { type Annotation, type Locator, useListedWords } from "../../lib/db";
import { activeMode } from "../../lib/modes";
import { useSettings } from "../../lib/settings";
import { usePeek } from "../../ui/peek";
import { keyOf, spellingsOf } from "../sozluk/dictionary";
import { clearAnnotations, drawAnnotations } from "./annotations";
import type { Engine } from "./engine";
import { applyLook, checkFace, LOOK_KEYS } from "./look";
import { clearSavedWords, markSavedWords, markWord } from "./lookup";

const WAKE_IDLE = 5 * 60 * 1000;

type LockableOrientation = ScreenOrientation & { lock?: (orientation: OrientationType) => Promise<void> };

export function useFullscreen(isActive: boolean) {
  const isOn = useSettings((s) => s.readerFullscreen);
  const lock = useSettings((s) => s.readerOrientationLock);
  useEffect(() => {
    if (!isActive || !isOn || !document.fullscreenEnabled) return;
    const orientation: LockableOrientation | undefined = screen.orientation;
    const lockNow = () => {
      if (lock && document.fullscreenElement) orientation?.lock?.(orientation.type).catch(() => undefined);
    };

    if (document.fullscreenElement) lockNow();
    else
      document.documentElement
        .requestFullscreen({ navigationUI: "hide" })
        .then(lockNow)
        .catch(() => undefined);
    return () => {
      if (lock) orientation?.unlock();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    };
  }, [isActive, isOn, lock]);
}

export function useRememberBook(isActive: boolean) {
  useEffect(() => {
    if (!isActive) return;
    const key = location.pathname;
    rememberBook(key);
    const onHide = () => {
      if (document.visibilityState === "hidden") rememberBook(key);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      forgetBook();
    };
  }, [isActive]);
}

export function useWakeLock(isActive: boolean, scroller: { current: HTMLElement | null }) {
  useEffect(() => {
    const element = scroller.current;
    if (!isActive || !element || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let isRequesting = false;
    let timer = 0;
    const release = () => {
      void lock?.release().catch(() => undefined);
      lock = undefined;
    };
    const keepAwake = () => {
      clearTimeout(timer);
      timer = window.setTimeout(release, WAKE_IDLE);
      if (document.visibilityState !== "visible" || isRequesting || (lock && !lock.released)) return;
      isRequesting = true;
      navigator.wakeLock
        .request("screen")
        .then((l) => {
          lock = l;
        })
        .catch(() => undefined)
        .finally(() => {
          isRequesting = false;
        });
    };
    keepAwake();
    element.addEventListener("scroll", keepAwake, { passive: true });
    element.addEventListener("pointerdown", keepAwake);
    document.addEventListener("visibilitychange", keepAwake);
    return () => {
      clearTimeout(timer);
      release();
      element.removeEventListener("scroll", keepAwake);
      element.removeEventListener("pointerdown", keepAwake);
      document.removeEventListener("visibilitychange", keepAwake);
    };
  }, [isActive, scroller]);
}

export const blockAt = (page: HTMLElement | null, at: Locator) =>
  page?.querySelector(`[data-s="${at.section}"] > [data-b="${at.block}"]`) ?? null;

export function useAnnotationDrawing(
  page: RefObject<HTMLElement | null>,
  view: unknown,
  annotations: Annotation[] | undefined,
  isActive: boolean,
): RefObject<Map<number, Range>> {
  const drawn = useRef(new Map<number, Range>());
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useLayoutEffect(() => {
    const element = page.current;
    if (isActive && element && annotations) drawn.current = drawAnnotations(element, annotations);
  }, [view, annotations, isActive]);
  useEffect(() => clearAnnotations, []);
  return drawn;
}

export function useSavedWordMarks(page: RefObject<HTMLElement | null>, view: unknown, isActive: boolean, lang: string) {
  const markListed = useSettings((s) => s.readerSavedWords) && lang === activeMode().learning;
  const listed = useListedWords();
  const [spellings, setSpellings] = useState<Set<string>>();
  useEffect(() => {
    if (!markListed || !listed) {
      setSpellings(undefined);
      return;
    }
    let isCurrent = true;
    spellingsOf(listed).then((found) => isCurrent && setSpellings(found));
    return () => {
      isCurrent = false;
    };
  }, [markListed, listed]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    const element = page.current;
    if (!spellings) clearSavedWords();
    else if (isActive && element) markSavedWords(element, spellings, lang, keyOf);
  }, [view, spellings, isActive, lang]);
  useEffect(() => clearSavedWords, []);
}

export function useLook(
  root: RefObject<HTMLElement | null>,
  engine: RefObject<Engine | null>,
  onModeChange: () => void,
) {
  const modeChanged = useEffectEvent(onModeChange);
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const initial = useSettings.getState();
    applyLook(element, initial);
    checkFace(initial.readerFont, initial.readerWeight);
    return useSettings.subscribe((s, previous) => {
      if (s.readerFont !== previous.readerFont || s.readerWeight !== previous.readerWeight) {
        checkFace(s.readerFont, s.readerWeight);
      }
      if (s.readerMode !== previous.readerMode) modeChanged();
      if (LOOK_KEYS.every((key) => s[key] === previous[key])) return;
      const reader = engine.current;
      if (reader) reader.restyle(() => applyLook(element, s));
      else applyLook(element, s);
    });
  }, [root, engine]);
}

export function useReaderTheme(isActive: boolean) {
  const readerTheme = useSettings((s) => s.readerTheme);
  useEffect(() => {
    if (!isActive) return;
    setReaderTheme(readerTheme);
    return () => setReaderTheme("auto");
  }, [isActive, readerTheme]);
  return readerTheme;
}

export function usePeekMarks(sentence: RefObject<{ text: string; range: Range } | null>) {
  useEffect(() => {
    const unsubscribe = usePeek.subscribe((s, previous) => {
      const around = sentence.current;
      if (!s.isOpen) markWord(null);
      else if (s.kind === "text" && previous.kind === "word" && around && s.word === around.text) {
        markWord(around.range);
      }
    });
    return () => {
      unsubscribe();
      markWord(null);
    };
  }, [sentence]);
}
