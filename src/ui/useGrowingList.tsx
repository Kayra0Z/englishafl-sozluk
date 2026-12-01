import { useEffect, useRef, useState } from "react";
import styles from "./useGrowingList.module.css";

const PAGE = 60;

export function useGrowingList(total: number): { limit: number; more: React.ReactNode } {
  const [limit, setLimit] = useState(PAGE);
  const mark = useRef<HTMLSpanElement>(null);
  const hasMore = total > limit;

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    const element = mark.current;
    if (!hasMore || !element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) setLimit((shown) => shown + PAGE);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasMore, limit]);

  return {
    limit,
    more: hasMore ? (
      <div className={styles.more} aria-hidden="true">
        <span ref={mark} className={styles.mark} />
      </div>
    ) : null,
  };
}
