import { tOf, useT } from "../../lib/i18n";
import type { Progress } from "./entries";
import styles from "./ListProgress.module.css";
import { LISTS } from "./strings";

const PARTS = ["known", "learning", "fresh"] as const;

export function progressLabel(progress: Progress): string {
  const names = tOf(LISTS).progress;
  return PARTS.filter((p) => progress[p] > 0)
    .map((p) => `${progress[p]} ${names[p]}`)
    .join(" · ");
}

export function ListProgress({ progress, withLegend = false }: { progress: Progress; withLegend?: boolean }) {
  const total = progress.fresh + progress.learning + progress.known;
  const t = useT(LISTS);
  if (total === 0) return null;
  const label = progressLabel(progress);
  return (
    <span className={styles.root}>
      <span className={styles.bar} role="img" aria-label={label}>
        {PARTS.map((p) => (progress[p] > 0 ? <span key={p} data-part={p} style={{ flexGrow: progress[p] }} /> : null))}
      </span>
      {withLegend && (
        <span className={`body-medium muted ${styles.legend}`} aria-hidden="true">
          {PARTS.filter((p) => progress[p] > 0).map((p) => (
            <span key={p}>
              <span className={styles.dot} data-part={p} />
              {progress[p]} {t.progress[p]}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
