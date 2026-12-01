import { type PointerEvent, useRef } from "react";
import { haptic } from "../lib/platform";

const LONG_PRESS = 500;
const MOVE_TOLERANCE = 10;

export function useLongPress(onLong: () => void, onRightClick: () => void) {
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const cancel = () => {
    if (press.current) clearTimeout(press.current.timer);
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      const timer = window.setTimeout(() => {
        if (press.current) press.current.fired = true;
        haptic();
        onLong();
      }, LONG_PRESS);
      press.current = { timer, x: e.clientX, y: e.clientY, fired: false };
    },
    onPointerMove: (e: PointerEvent) => {
      const p = press.current;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_TOLERANCE) clearTimeout(p.timer);
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,

    onContextMenu: (e: { preventDefault: () => void }) => {
      e.preventDefault();
      const p = press.current;
      if (p?.fired) return;
      if (!p) {
        onRightClick();
        return;
      }
      clearTimeout(p.timer);
      p.fired = true;
      haptic();
      onLong();
    },

    wasLong: () => {
      const fired = press.current?.fired === true;
      press.current = null;
      return fired;
    },
  };
}
