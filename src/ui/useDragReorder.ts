import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { haptic } from "../lib/platform";

export function useDragReorder({
  onMove,
  onDrop,
}: {
  onMove: (by: number, via: "pointer" | "key") => boolean;
  onDrop?: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const drag = useRef<{ y: number; height: number } | null>(null);

  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    setOffset(0);
    onDrop?.();
  };

  const handle = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const row = e.currentTarget.closest("m3e-list-item, m3e-list-action");
      drag.current = { y: e.clientY, height: row?.getBoundingClientRect().height ?? 56 };
      e.currentTarget.setPointerCapture(e.pointerId);
      e.stopPropagation();
      haptic();
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const state = drag.current;
      if (!state) return;
      let dy = e.clientY - state.y;
      const step = Math.trunc((dy + Math.sign(dy) * (state.height / 2)) / state.height);
      if (step !== 0 && onMove(step, "pointer")) {
        haptic(4);
        state.y += step * state.height;
        dy = e.clientY - state.y;
      }
      setOffset(dy);
    },
    onPointerUp: end,
    onPointerCancel: end,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      e.stopPropagation();
      onMove(e.key === "ArrowUp" ? -1 : 1, "key");
      const target = e.currentTarget;
      requestAnimationFrame(() => target.focus());
    },
    onClick: (e: { stopPropagation: () => void }) => e.stopPropagation(),
  };

  return { offset, isDragging: offset !== 0, handle };
}
