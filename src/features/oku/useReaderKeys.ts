import { type RefObject, useEffect, useEffectEvent } from "react";
import { usePeek } from "../../ui/peek";
import type { Engine } from "./engine";
import { MOVE_KEYS, OWN_KEYS, TEXT_FIELD } from "./KeysDialog";
import { selectionIn } from "./lookup";

const ARROW_LINES = 2;
const PAGE_OVERLAP = 2;

export function useReaderKeys(
  isActive: boolean,
  {
    page,
    scroller,
    engine,
    isPaged,
    hasHits,
    onSearch,
    onKeys,
    onHome,
    onEnd,
    onStepHit,
    onCloseHits,
  }: {
    page: RefObject<HTMLElement | null>;
    scroller: RefObject<HTMLElement | null>;
    engine: RefObject<Engine | null>;
    isPaged: boolean;
    hasHits: boolean;
    onSearch: () => void;
    onKeys: () => void;
    onHome: () => void;
    onEnd: () => void;
    onStepHit: (delta: number) => void;
    onCloseHits: () => void;
  },
) {
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === "f") {
      e.preventDefault();
      onSearch();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("m3e-dialog[open], m3e-bottom-sheet[open]"))
      return;
    const target = e.target instanceof Element ? e.target : null;
    if (usePeek.getState().isOpen || target?.closest(TEXT_FIELD)) return;

    const isSelecting = page.current !== null && selectionIn(page.current) !== null;
    const element = scroller.current;
    if (!element) return;
    const line = Number.parseFloat(getComputedStyle(page.current ?? element).lineHeight) || 32;
    const screen = element.clientHeight - PAGE_OVERLAP * line;
    const scroll = (by: number) => {
      const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
      element.scrollBy({ top: by, behavior: smooth ? "smooth" : "instant" });
    };
    const turn = (by: number) => () => engine.current?.turn(by);
    const moves: Record<string, (() => void) | undefined> = isPaged
      ? {
          arrowright: e.shiftKey ? undefined : turn(1),
          arrowdown: e.shiftKey ? undefined : turn(1),
          arrowleft: e.shiftKey ? undefined : turn(-1),
          arrowup: e.shiftKey ? undefined : turn(-1),
          pagedown: turn(1),
          pageup: turn(-1),
          " ": turn(e.shiftKey ? -1 : 1),
        }
      : {
          arrowdown: e.shiftKey ? undefined : () => scroll(ARROW_LINES * line),
          arrowup: e.shiftKey ? undefined : () => scroll(-ARROW_LINES * line),
          pagedown: () => scroll(screen),
          pageup: () => scroll(-screen),
          " ": () => scroll(e.shiftKey ? -screen : screen),
        };
    const actions: Record<string, (() => void) | undefined> = {
      ...moves,
      home: onHome,
      end: onEnd,
      "?": onKeys,

      f3: hasHits ? () => onStepHit(e.shiftKey ? -1 : 1) : undefined,
      escape: hasHits && !isSelecting ? onCloseHits : undefined,
    };
    const action = actions[key];
    if (!action || (MOVE_KEYS.has(key) && target?.closest(OWN_KEYS))) return;
    e.preventDefault();
    action();
  });

  useEffect(() => {
    if (!isActive) return;
    const listener = (e: KeyboardEvent) => onKey(e);
    addEventListener("keydown", listener, true);
    return () => removeEventListener("keydown", listener, true);
  }, [isActive]);
}
