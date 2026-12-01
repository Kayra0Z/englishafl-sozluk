import { type RefObject, useEffect, useRef, useState } from "react";
import { useSettings } from "../../lib/settings";
import type { Engine, View } from "./engine";
import { LOOK_KEYS, READER_SIZE } from "./look";
import { markPlace, sentenceIn } from "./lookup";
import { rangeIn } from "./position";
import { blockAt } from "./readerHooks";

const SIZE_SHOWN = 900;
const WHEEL_STEP = 40;
const PLACE_SHOWN = 1800;
const PLACE_ARMED = 400;

const clampSize = (size: number) => Math.max(READER_SIZE.min, Math.min(READER_SIZE.max, Math.round(size)));

export function usePinchSize(scroller: RefObject<HTMLElement | null>, isActive: boolean): number | undefined {
  const [shown, setShown] = useState<number>();
  useEffect(() => {
    const element = scroller.current;
    if (!isActive || !element) return;
    let pinch: { distance: number; size: number } | null = null;
    let wheel = 0;
    let hide = 0;
    let frame = 0;
    let wanted: number | undefined;
    const apply = (size: number) => {
      wanted = clampSize(size);
      setShown(wanted);
      clearTimeout(hide);
      hide = window.setTimeout(() => setShown(undefined), SIZE_SHOWN);
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const settings = useSettings.getState();
        if (wanted !== undefined && wanted !== settings.readerSize) settings.set("readerSize", wanted);
      });
    };
    const current = () => wanted ?? useSettings.getState().readerSize;
    const spread = (touches: TouchList) => {
      const a = touches.item(0);
      const b = touches.item(1);
      return a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const distance = spread(e.touches);
      pinch = distance > 0 ? { distance, size: useSettings.getState().readerSize } : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      apply(pinch.size * (spread(e.touches) / pinch.distance));
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = null;
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      wheel += e.deltaY;
      if (Math.abs(wheel) < WHEEL_STEP) return;
      apply(current() - Math.sign(wheel));
      wheel = 0;
    };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const step = { "+": 1, "=": 1, "-": -1, _: -1 }[e.key];
      if (step === undefined && e.key !== "0") return;
      e.preventDefault();
      apply(step === undefined ? useSettings.getInitialState().readerSize : current() + step);
    };
    const touchAction = element.style.touchAction;
    element.style.touchAction = "pan-x pan-y";
    element.addEventListener("touchstart", onStart, { passive: true });
    element.addEventListener("touchmove", onMove, { passive: false });
    element.addEventListener("touchend", onEnd, { passive: true });
    element.addEventListener("touchcancel", onEnd, { passive: true });
    element.addEventListener("wheel", onWheel, { passive: false });
    addEventListener("keydown", onKey, true);
    return () => {
      element.style.touchAction = touchAction;
      element.removeEventListener("touchstart", onStart);
      element.removeEventListener("touchmove", onMove);
      element.removeEventListener("touchend", onEnd);
      element.removeEventListener("touchcancel", onEnd);
      element.removeEventListener("wheel", onWheel);
      removeEventListener("keydown", onKey, true);
      clearTimeout(hide);
      cancelAnimationFrame(frame);
    };
  }, [scroller, isActive]);
  return shown;
}

export function usePlaceMark(
  page: RefObject<HTMLElement | null>,
  scroller: RefObject<HTMLElement | null>,
  engine: RefObject<Engine | null>,
  view: View | undefined,
  { lang, hasPlace }: { lang: string; hasPlace: boolean },
) {
  const isShown = useRef(false);
  const [restyled, setRestyled] = useState(0);
  const isOpening = useRef(hasPlace);

  useEffect(
    () =>
      useSettings.subscribe((s, previous) => {
        if (LOOK_KEYS.some((key) => s[key] !== previous[key])) setRestyled((n) => n + 1);
      }),
    [],
  );

  const shows = view !== undefined;
  useEffect(() => {
    if (!shows) return;
    if (restyled === 0 && !isOpening.current) return;
    isOpening.current = false;
    const element = scroller.current;
    let timer = 0;
    let armed = 0;
    const clear = () => {
      if (!isShown.current) return;
      isShown.current = false;
      markPlace(null);
    };
    const frame = requestAnimationFrame(() => {
      const at = engine.current?.locator();
      const block = at && blockAt(page.current, at);
      const text = block?.textContent ?? "";
      const sentence = at && sentenceIn(text, Math.min(at.offset, Math.max(0, text.length - 1)), lang);
      const range = block && sentence && rangeIn(block, sentence.start, sentence.end);
      if (!range) return;
      markPlace(range);
      isShown.current = true;
      timer = window.setTimeout(clear, PLACE_SHOWN);
      armed = window.setTimeout(() => {
        element?.addEventListener("scroll", clear, { once: true, passive: true });
        addEventListener("pointerdown", clear, { once: true, passive: true });
        addEventListener("keydown", clear, { once: true });
        addEventListener("wheel", clear, { once: true, passive: true });
      }, PLACE_ARMED);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      clearTimeout(armed);
      element?.removeEventListener("scroll", clear);
      removeEventListener("pointerdown", clear);
      removeEventListener("keydown", clear);
      removeEventListener("wheel", clear);
      clear();
    };
  }, [shows, restyled, page, scroller, engine, lang]);
}
