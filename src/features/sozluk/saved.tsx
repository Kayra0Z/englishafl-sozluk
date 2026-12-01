import { M3eIcon } from "@m3e/react/icon";
import type { M3eIconButtonElement } from "@m3e/web/icon-button";
import { useRef } from "react";
import {
  countEntries,
  SAVED_LIST_ID,
  toggleInList,
  useIsInList,
  useWordStatus,
  type WordContext,
  writeErrorMessage,
} from "../../lib/db";
import { tOf, useT } from "../../lib/i18n";
import { offerInstall } from "../../lib/install";
import { haptic, notify } from "../../lib/platform";
import { IconButton } from "../../ui/IconButton";
import { listPicker } from "../../ui/listPicker";
import { COMMON } from "../../ui/strings";
import { SOZLUK } from "./strings";
import { lookupHint } from "./Yours";

const INSTALL_AFTER_SAVES = 3;

export async function toggleSaved(word: string, context?: WordContext): Promise<void> {
  haptic();
  let nowSaved: boolean;
  try {
    nowSaved = await toggleInList(SAVED_LIST_ID, word, context);
  } catch (error) {
    notify(writeErrorMessage(error));
    return;
  }
  const t = tOf(SOZLUK);
  notify(
    nowSaved ? t.savedAdded : t.savedRemoved,
    nowSaved
      ? { label: t.addToList, onAction: () => listPicker.open(word) }
      : { label: tOf(COMMON).undo, onAction: () => void toggleSaved(word) },
  );
  if (nowSaved && (await countEntries(SAVED_LIST_ID)) >= INSTALL_AFTER_SAVES) offerInstall();
}

const LONG_PRESS = 500;
const MOVE_TOLERANCE = 10;

export function SaveButton({ word, context }: { word: string; context?: WordContext }) {
  const t = useT(SOZLUK);
  const isSaved = useIsInList(SAVED_LIST_ID, word);
  const isAsking = lookupHint(useWordStatus(word)) !== null;
  const press = useRef<{ timer: number; x: number; y: number; opened: boolean } | null>(null);

  const openPicker = () => {
    if (press.current?.opened) return;
    if (press.current) press.current.opened = true;
    haptic();
    listPicker.open(word);
  };
  const cancelTimer = () => {
    if (press.current) clearTimeout(press.current.timer);
  };

  return (
    <IconButton
      toggle
      selected={isSaved === true}
      {...(isAsking && { variant: "tonal" as const })}
      label={isSaved ? t.unsave : t.save}
      onPointerDown={(e) => {
        const timer = e.pointerType === "mouse" ? 0 : window.setTimeout(openPicker, LONG_PRESS);
        press.current = { timer, x: e.clientX, y: e.clientY, opened: false };
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_TOLERANCE) clearTimeout(p.timer);
      }}
      onPointerUp={cancelTimer}
      onPointerCancel={cancelTimer}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!press.current) press.current = { timer: 0, x: 0, y: 0, opened: false };
        openPicker();
      }}
      onClick={(e) => {
        if (press.current?.opened) {
          press.current = null;
          (e.currentTarget as M3eIconButtonElement).selected = isSaved === true;
          return;
        }
        press.current = null;
        void toggleSaved(word, context);
      }}
    >
      <M3eIcon name="bookmark" />
      <M3eIcon slot="selected" name="bookmark" filled className="pop-now" />
    </IconButton>
  );
}
