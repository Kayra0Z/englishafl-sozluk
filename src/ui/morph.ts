import { flushSync } from "react-dom";
import { create } from "zustand";

export const useMorph = create<{ word: string | null }>(() => ({ word: null }));

export function morphWord(word: string, from: HTMLElement | null | undefined, open: () => void): void {
  if (!from || !document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    open();
    return;
  }
  from.style.viewTransitionName = "headword";
  const transition = document.startViewTransition(() => {
    from.style.viewTransitionName = "";
    flushSync(() => {
      useMorph.setState({ word });
      open();
    });
  });
  transition.ready.catch(() => undefined);
  transition.finished.catch(() => undefined).finally(() => useMorph.setState({ word: null }));
}

export function crossfade(update: () => void | Promise<void>, kind: "fade" | "arrive" = "fade"): void {
  const isQuiet = document.visibilityState !== "visible" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || isQuiet) {
    void update();
    return;
  }
  const root = document.documentElement;
  root.dataset.crossfade = kind;
  const transition = document.startViewTransition(update);
  transition.ready.catch(() => undefined);
  transition.finished.catch(() => undefined).finally(() => delete root.dataset.crossfade);
}

export const morphSource = (root: Element | null | undefined, word: string) =>
  root?.querySelector<HTMLElement>(`[data-morph="${CSS.escape(word)}"]`) ?? undefined;
