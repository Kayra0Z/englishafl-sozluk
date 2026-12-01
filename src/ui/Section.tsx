import { M3eIcon } from "@m3e/react/icon";
import type { ReactNode } from "react";
import styles from "./Section.module.css";

interface SectionProps {
  title?: ReactNode;

  action?: ReactNode;
  children: ReactNode;
}

export function Section({ title, action, children }: SectionProps) {
  return (
    <section className={styles.section}>
      {(title || action) && (
        <header className={styles.header}>
          {title && <h2 className={`title-small ${styles.title}`}>{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

interface EmptyStateProps {
  icon: string;
  title: string;
  description: string;
  children?: ReactNode;
}

export function EmptyState({ icon, title, description, children }: EmptyStateProps) {
  return (
    <div className={styles.empty}>
      <span className={styles.emptyIcon} aria-hidden>
        <M3eIcon name={icon} />
      </span>
      <h2 className="title-large serif">{title}</h2>
      <p className={`body-medium muted ${styles.emptyText}`}>{description}</p>
      {children && <div className={styles.emptyActions}>{children}</div>}
    </div>
  );
}
