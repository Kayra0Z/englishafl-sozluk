import { M3eDialog } from "@m3e/react/dialog";
import type { PointerEvent, WheelEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { useCloseOnBack } from "../../app/nav";
import { useT } from "../../lib/i18n";
import styles from "./Reader.module.css";
import { READER } from "./strings";

const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;

interface Point {
  x: number;
  y: number;
}

export function ImageViewer({
  image,
  onClose,
}: {
  image: { src: string; alt: string } | undefined;
  onClose: () => void;
}) {
  const t = useT(READER);
  const [shown, setShown] = useState(image);
  if (image && image !== shown) setShown(image);
  useCloseOnBack(image !== undefined, onClose);

  const frame = useRef<HTMLDivElement>(null);
  const element = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const view = useRef({ scale: 1, x: 0, y: 0 });

  const center = useRef<Point>({ x: 0, y: 0 });

  const pinch = useRef<{ distance: number; mid: Point; scale: number; x: number; y: number } | null>(null);
  const pending = useRef(0);
  useEffect(() => () => cancelAnimationFrame(pending.current), []);

  const measure = () => {
    const box = frame.current?.getBoundingClientRect();
    if (box) center.current = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  };

  const apply = (smooth = false) => {
    const img = element.current;
    if (!img) return;
    if (smooth) img.dataset.smooth = "";
    else delete img.dataset.smooth;
    if (pending.current) return;
    pending.current = requestAnimationFrame(() => {
      pending.current = 0;
      const { scale, x, y } = view.current;
      img.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
    });
  };

  const zoomAt = (scale: number, at: Point, smooth = false) => {
    const next = Math.min(MAX_SCALE, Math.max(1, scale));
    const ratio = next / view.current.scale;
    const c = center.current;
    view.current =
      next === 1
        ? { scale: 1, x: 0, y: 0 }
        : {
            scale: next,
            x: at.x - c.x - ratio * (at.x - c.x - view.current.x),
            y: at.y - c.y - ratio * (at.y - c.y - view.current.y),
          };
    apply(smooth);
  };

  const reset = () => {
    view.current = { scale: 1, x: 0, y: 0 };
    pointers.current.clear();
    pinch.current = null;
    if (element.current) delete element.current.dataset.moving;
    apply();
  };

  const fingers = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b
      ? { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
      : null;
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    if (pointers.current.size === 0) {
      measure();
      if (element.current) element.current.dataset.moving = "";
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const two = fingers();
    pinch.current = two && { ...two, ...view.current };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const two = fingers();
    const start = pinch.current;
    if (two && start) {
      const { distance, mid } = two;

      view.current = { scale: start.scale, x: start.x + mid.x - start.mid.x, y: start.y + mid.y - start.mid.y };
      zoomAt((start.scale * distance) / start.distance, mid);
    } else if (view.current.scale > 1) {
      view.current.x += e.clientX - last.x;
      view.current.y += e.clientY - last.y;
      apply();
    }
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    pinch.current = null;

    if (pointers.current.size === 0 && element.current) delete element.current.dataset.moving;
  };

  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    measure();
    zoomAt(view.current.scale * Math.exp(-e.deltaY / 300), { x: e.clientX, y: e.clientY });
  };

  return (
    <M3eDialog
      open={image !== undefined}
      dismissible
      close-label={t.close}
      className={styles.imageViewer}
      onClosed={() => {
        reset();
        onClose();
      }}
    >
      {shown && (
        // biome-ignore lint/a11y/noStaticElementInteractions: intentional
        <div
          ref={frame}
          className={styles.viewerFrame}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
          onDoubleClick={(e) => {
            measure();
            zoomAt(view.current.scale > 1 ? 1 : DOUBLE_TAP_SCALE, { x: e.clientX, y: e.clientY }, true);
          }}
        >
          <img
            ref={element}
            src={shown.src}
            alt={shown.alt}
            className={styles.viewerImage}
            draggable={false}
            decoding="async"
          />
        </div>
      )}
      {shown?.alt && <p className={`body-medium ${styles.viewerCaption}`}>{shown.alt}</p>}
    </M3eDialog>
  );
}
