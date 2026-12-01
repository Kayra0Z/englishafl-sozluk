import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { type Book, type BookSection, loadSections, savePageCounts } from "../../lib/db";
import { useSettings } from "../../lib/settings";
import { SectionBoundary, SectionView } from "./Blocks";
import { LOOK_KEYS } from "./look";
import { pagesIn } from "./pages";
import styles from "./Reader.module.css";

const COUNT_STEP = 2;

const whenIdle = (task: () => void) =>
  "requestIdleCallback" in window ? requestIdleCallback(task, { timeout: 1000 }) : setTimeout(task, 50);

export function PageCounter({ book, onCount }: { book: Book; onCount: (counts: readonly number[]) => void }) {
  const look = useSettings((s) => LOOK_KEYS.map((key) => s[key]).join("|"));
  const element = useRef<HTMLElement>(null);
  const [size, setSize] = useState("");
  const [fonts, setFonts] = useState(0);
  const [batch, setBatch] = useState<{
    run: number;
    start: number;
    rows: { index: number; row: BookSection | undefined }[];
  }>();
  const run = useRef(0);
  const counts = useRef<number[]>([]);

  const cached = useRef<readonly number[]>(undefined);
  const key = `${look}|${size}`;
  const report = useEffectEvent(onCount);

  useEffect(() => {
    const root = element.current;
    if (!root) return;
    const measure = () => {
      const { width, height } = root.getBoundingClientRect();
      if (width > 0 && height > 0) setSize(`${width}×${height}`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    const onFonts = () => setFonts((n) => n + 1);
    document.fonts.addEventListener("loadingdone", onFonts);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", onFonts);
    };
  }, []);

  const load = useEffectEvent(async (id: number, start: number) => {
    const indexes = Array.from({ length: Math.min(COUNT_STEP, book.sectionCount - start) }, (_, k) => start + k);
    const rows = await loadSections(book.id, indexes).catch(() => indexes.map(() => undefined));
    if (id === run.current) setBatch({ run: id, start, rows: indexes.map((index, k) => ({ index, row: rows[k] })) });
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    if (!size) return;
    const id = ++run.current;
    counts.current = [];
    const kept = book.pageCounts;
    cached.current = kept?.key === key && kept.counts.length === book.sectionCount ? kept.counts : undefined;
    report(cached.current ? [...cached.current] : []);
    void load(id, 0);
  }, [look, size, fonts]);

  useLayoutEffect(() => {
    if (!batch || batch.run !== run.current) return;
    let isCurrent = true;

    const expected = batch.rows.reduce(
      (n, { row }) => n + (row?.blocks.filter((block) => block.type === "image").length ?? 0),
      0,
    );
    let timer = 0;
    let tries = 0;
    const measure = () => {
      const root = element.current;
      if (!root || !isCurrent) return;
      const images = [...root.querySelectorAll("img")];
      if (images.length < expected && tries++ < 20) {
        timer = window.setTimeout(measure, 50);
        return;
      }
      void Promise.all(images.map((img) => img.decode().catch(() => undefined))).then(() => {
        if (!isCurrent) return;
        const width = root.getBoundingClientRect().width;
        if (width === 0) {
          whenIdle(() => isCurrent && setBatch({ ...batch }));
          return;
        }
        for (const { index } of batch.rows) {
          const box = root.querySelector<HTMLElement>(`:scope > [data-s="${index}"]`);
          counts.current[index] = box ? pagesIn(box, width) : 1;
        }
        const next = batch.start + COUNT_STEP;
        if (next < book.sectionCount) {
          if (!cached.current) report([...counts.current]);
          whenIdle(() => void load(batch.run, next));
          return;
        }
        const done = [...counts.current];
        const isSame = (kept: readonly number[] | undefined) =>
          kept?.length === done.length && kept.every((n, i) => n === done[i]);
        if (!isSame(cached.current)) report(done);
        if (book.pageCounts?.key !== key || !isSame(book.pageCounts.counts)) void savePageCounts(book.id, key, done);
        setBatch(undefined);
      });
    };
    timer = window.setTimeout(measure);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [batch, book.sectionCount, book.id, book.pageCounts, key]);

  return (
    <article
      ref={element}
      className={styles.page}
      data-mode="pages"
      aria-hidden="true"
      inert
      style={{ position: "absolute", inset: 0, visibility: "hidden", pointerEvents: "none" }}
    >
      {batch?.rows.map(
        ({ index, row }) =>
          row && (
            <SectionBoundary key={index} index={index} blocks={row.blocks} onRetry={() => undefined}>
              <SectionView index={index} blocks={row.blocks} />
            </SectionBoundary>
          ),
      )}
    </article>
  );
}
