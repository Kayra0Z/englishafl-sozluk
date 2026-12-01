import { type RefObject, useEffect } from "react";
import { haptic } from "../lib/platform";
import { nav } from "./nav";

const EDGE = 24;
const SLOP = 8;
const SETTLE_MS = 220;
const SETTLE = `transform ${SETTLE_MS}ms cubic-bezier(0.2, 0, 0, 1)`;
const PARALLAX = 0.3;

export const hasEdgeBack = () =>
  (/iPhone|iPod|iPad/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) &&
  (matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);

export function useEdgeBack(tab: RefObject<HTMLElement | null>, isEnabled: boolean) {
  useEffect(() => {
    const element = tab.current;
    if (!element || !isEnabled || !hasEdgeBack()) return;
    type Swipe = {
      x: number;
      y: number;
      dx: number;

      sample: { dx: number; t: number };
      engaged: boolean;
      top?: HTMLElement | undefined;
      below?: HTMLElement | undefined;
    };
    let swipe: Swipe | null = null;

    const layers = () => {
      const all = [...element.querySelectorAll<HTMLElement>(":scope > section")];
      return {
        top: all.filter((l) => l.dataset.role === "top").at(-1),
        below: all.filter((l) => l.dataset.role === "below").at(-1),
      };
    };
    const place = (top: HTMLElement, below: HTMLElement, dx: number, transition = "none") => {
      const width = element.clientWidth;
      top.style.transition = transition;
      below.style.transition = transition;
      top.style.transform = `translateX(${dx}px)`;
      below.style.transform = `translateX(${(dx - width) * PARALLAX}px)`;
    };
    const clear = (...layers: HTMLElement[]) => {
      for (const layer of layers) {
        layer.style.transition = "";
        layer.style.transform = "";
        delete layer.dataset.peek;
      }
    };

    const onStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      swipe =
        e.touches.length === 1 && touch && touch.clientX <= EDGE
          ? { x: touch.clientX, y: touch.clientY, dx: 0, sample: { dx: 0, t: e.timeStamp }, engaged: false }
          : null;
    };
    const onMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!swipe || !touch) return;
      const dx = Math.max(0, touch.clientX - swipe.x);
      const dy = touch.clientY - swipe.y;
      if (!swipe.engaged) {
        if (Math.abs(dy) > SLOP && Math.abs(dy) >= dx) {
          swipe = null;
          return;
        }
        if (dx < SLOP) return;
        swipe.engaged = true;
        if (!nav.hasOverlay()) {
          const { top, below } = layers();
          if (top && below) {
            below.dataset.peek = "";
            swipe.top = top;
            swipe.below = below;
          }
        }
      }
      e.preventDefault();
      if (e.timeStamp - swipe.sample.t > 80) swipe.sample = { dx: swipe.dx, t: e.timeStamp };
      swipe.dx = dx;
      if (swipe.top && swipe.below) place(swipe.top, swipe.below, dx);
    };
    const onEnd = (e: TouchEvent) => {
      const done = swipe;
      swipe = null;
      if (!done?.engaged) return;
      const width = element.clientWidth;
      const speed = (done.dx - done.sample.dx) / Math.max(1, e.timeStamp - done.sample.t);
      const isBack = done.dx > width / 3 || (speed > 0.5 && done.dx > 40);
      const { top, below } = done;
      if (!top || !below) {
        if (isBack) nav.back();
        return;
      }
      place(top, below, isBack ? width : 0, SETTLE);
      setTimeout(() => {
        if (!isBack) {
          clear(top, below);
          return;
        }
        haptic();
        nav.back({ quiet: true });
        setTimeout(() => clear(top, below), 50);
      }, SETTLE_MS);
    };

    element.addEventListener("touchstart", onStart, { passive: true });
    element.addEventListener("touchmove", onMove, { passive: false });
    element.addEventListener("touchend", onEnd);
    element.addEventListener("touchcancel", onEnd);
    return () => {
      element.removeEventListener("touchstart", onStart);
      element.removeEventListener("touchmove", onMove);
      element.removeEventListener("touchend", onEnd);
      element.removeEventListener("touchcancel", onEnd);
    };
  }, [tab, isEnabled]);
}
