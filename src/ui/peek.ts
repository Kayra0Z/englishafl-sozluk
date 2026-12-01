import { create } from "zustand";
import type { Locator } from "../lib/db";
import { activeMode, type Language } from "../lib/modes";

export interface PeekAnchor {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface OpenEvent {
  currentTarget: EventTarget | null;
  clientY: number;

  detail: number;
}

export type PeekLang = Language;

export interface ReadingContext {
  bookId: number;
  sentence?: string;
  locator?: Locator;

  phrases?: string[];
}

interface PeekState {
  word: string;

  kind: "word" | "text";

  lang: PeekLang;
  context?: ReadingContext;
  isOpen: boolean;
  anchor?: PeekAnchor;

  opener?: HTMLElement;
  viaKeyboard: boolean;
}

export const usePeek = create<PeekState>(() => ({
  word: "",
  kind: "word",
  lang: activeMode().learning,
  isOpen: false,
  viaKeyboard: false,
}));

export const peek = {
  open(word: string, e?: OpenEvent, lang: PeekLang = activeMode().learning) {
    const opener = e?.currentTarget instanceof HTMLElement ? e.currentTarget : undefined;

    const rects = opener ? [...opener.getClientRects()] : [];
    const rect = rects.find((r) => e && e.clientY >= r.top && e.clientY <= r.bottom) ?? rects[0];
    usePeek.setState({
      word,
      kind: "word",
      lang,
      context: undefined,
      isOpen: true,
      anchor: rect && { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
      opener,
      viaKeyboard: e?.detail === 0,
    });
  },

  openAt(word: string, anchor: PeekAnchor, lang: PeekLang = activeMode().learning, context?: ReadingContext) {
    usePeek.setState({
      word,
      kind: "word",
      lang,
      context,
      isOpen: true,
      anchor,
      opener: undefined,
      viaKeyboard: false,
    });
  },

  translateAt(text: string, anchor: PeekAnchor, lang: PeekLang = activeMode().learning) {
    usePeek.setState({
      word: text,
      kind: "text",
      lang,
      context: undefined,
      isOpen: true,
      anchor,
      opener: undefined,
      viaKeyboard: false,
    });
  },

  replace: (word: string, lang: PeekLang = activeMode().learning) =>
    usePeek.setState({ word, kind: "word", lang, context: undefined }),

  openTranslate(text: string, lang: PeekLang = activeMode().learning) {
    usePeek.setState({
      word: text,
      kind: "text",
      lang,
      context: undefined,
      isOpen: true,
      anchor: undefined,
      opener: undefined,
      viaKeyboard: false,
    });
  },

  translate: (text: string) => usePeek.setState({ word: text, kind: "text", context: undefined }),

  phrase: (phrase: string) => usePeek.setState({ word: phrase, kind: "word" }),
  close: () => usePeek.setState({ isOpen: false }),
};
