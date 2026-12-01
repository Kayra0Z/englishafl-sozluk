import { M3eButton } from "@m3e/react/button";
import { M3eIcon } from "@m3e/react/icon";
import { M3eToolbar } from "@m3e/react/toolbar";
import type { M3eToolbarElement } from "@m3e/web/toolbar";
import { type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useT } from "../../lib/i18n";
import { copyText, hasSelectionSearchPanel, useHasMouse } from "../../lib/platform";
import { IconButton } from "../../ui/IconButton";
import { lookupText, PHRASE_MAX_WORDS, plainText, selectionIn, wordCount } from "./lookup";
import styles from "./Reader.module.css";
import { READER } from "./strings";

interface Picked {
  text: string;
  range: Range;
}

type Mode = "none" | "phrase" | "passage";

const CLEAR_DELAY = 100;
const GAP = 8;
const MARGIN = 16;
const TOP_ROOM = 72;

const canShare = typeof navigator !== "undefined" && "share" in navigator;
const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;

export function SelectionBar({
  page,
  lang,
  title,
  onLookUp,
  onTranslate,
  onHighlight,
  onNote,
  onListen,
  onDock,
}: {
  page: RefObject<HTMLElement | null>;
  lang: string;

  title: string;
  onLookUp: (text: string, range: Range) => void;
  onTranslate: (text: string, range: Range) => void;
  onHighlight: (text: string, range: Range) => void;
  onNote: (text: string, range: Range) => void;

  onListen: (text: string) => void;

  onDock: () => void;
}) {
  const t = useT(READER);
  const hasMouse = useHasMouse();
  const bar = useRef<M3eToolbarElement>(null);
  const picked = useRef<Picked | null>(null);
  const [mode, setMode] = useState<Mode>("none");

  const place = useEffectEvent(() => {
    const element = bar.current;
    const selection = picked.current;
    if (!hasMouse || !element || !selection) return;
    const box = selection.range.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = element;
    const x = Math.min(Math.max(box.left + box.width / 2 - width / 2, MARGIN), innerWidth - width - MARGIN);
    const above = box.top - GAP - height;
    const y = above >= TOP_ROOM ? above : Math.min(box.bottom + GAP, innerHeight - height - MARGIN);
    element.style.translate = `${x}px ${y}px`;
    element.toggleAttribute("data-away", box.bottom < TOP_ROOM || box.top > innerHeight);
  });

  const changed = useEffectEvent((found: Picked | null) => {
    const isNew = !picked.current;
    picked.current = found;
    if (!found) {
      setMode("none");
      return;
    }
    setMode(wordCount(found.text, lang) <= PHRASE_MAX_WORDS ? "phrase" : "passage");
    if (isNew && !hasMouse) onDock();
    place();
  });

  useEffect(() => {
    let clearTimer = 0;
    let isMouseDown = false;
    const update = () => {
      const element = page.current;
      const found = element && !isMouseDown ? selectionIn(element) : null;
      clearTimeout(clearTimer);
      if (found) changed(found);
      else clearTimer = window.setTimeout(() => changed(null), CLEAR_DELAY);
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && page.current?.contains(e.target as Node)) isMouseDown = true;
    };
    const up = () => {
      if (!isMouseDown) return;
      isMouseDown = false;
      update();
    };
    document.addEventListener("selectionchange", update);
    addEventListener("pointerdown", down, true);
    addEventListener("pointerup", up, true);
    return () => {
      clearTimeout(clearTimer);
      document.removeEventListener("selectionchange", update);
      removeEventListener("pointerdown", down, true);
      removeEventListener("pointerup", up, true);
    };
  }, [page]);

  useLayoutEffect(() => {
    if (mode === "none") return;
    place();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      getSelection()?.removeAllRanges();
    };
    const follow = () => place();

    const sized = new ResizeObserver(follow);
    if (bar.current) sized.observe(bar.current);
    addEventListener("scroll", follow, { capture: true, passive: true });
    addEventListener("resize", follow);
    addEventListener("keydown", onKey, true);
    return () => {
      sized.disconnect();
      removeEventListener("scroll", follow, true);
      removeEventListener("resize", follow);
      removeEventListener("keydown", onKey, true);
    };
  }, [mode]);

  if (mode === "none") return null;

  const act = (action: (selection: Picked) => void) => () => {
    const selection = picked.current;
    if (!selection) return;
    getSelection()?.removeAllRanges();
    action(selection);
  };

  return (
    <M3eToolbar
      ref={bar}
      elevated
      shape="rounded"
      aria-label={t.selectedText}
      className={styles.selectionBar}
      data-docked={hasMouse ? undefined : hasSelectionSearchPanel() ? "top" : "bottom"}
      onMouseDown={(e) => e.preventDefault()}
    >
      {mode === "phrase" && (
        <M3eButton variant="text" onClick={act(({ text, range }) => onLookUp(lookupText(text), range))}>
          {hasMouse && <M3eIcon slot="icon" name="search" />}
          {t.find}
        </M3eButton>
      )}
      <M3eButton variant="text" onClick={act(({ text, range }) => onTranslate(plainText(text), range))}>
        {hasMouse && <M3eIcon slot="icon" name="translate" />}
        {t.translate}
      </M3eButton>
      <IconButton label={t.highlightAction} onClick={act(({ text, range }) => onHighlight(text, range))}>
        <M3eIcon name="ink_highlighter" />
      </IconButton>
      <IconButton label={t.addNote} onClick={act(({ text, range }) => onNote(text, range))}>
        <M3eIcon name="edit_note" />
      </IconButton>
      {canSpeak && (
        <IconButton label={t.listen} onClick={act(({ text }) => onListen(plainText(text)))}>
          <M3eIcon name="volume_up" />
        </IconButton>
      )}

      {hasMouse && (
        <IconButton label={t.copy} onClick={act(({ text }) => void copyText(text))}>
          <M3eIcon name="content_copy" />
        </IconButton>
      )}
      {canShare && (
        <IconButton
          label={t.share}
          onClick={act(({ text }) => {
            navigator.share({ text: `“${plainText(text)}”\n— ${title}` }).catch(() => undefined);
          })}
        >
          <M3eIcon name="share" />
        </IconButton>
      )}
    </M3eToolbar>
  );
}
