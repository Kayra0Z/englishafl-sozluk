import { Children, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { uiLocale } from "../lib/i18n";
import "../styles/print.css";
import styles from "./PrintDocument.module.css";

export interface PrintHeader {
  kind: string;
  title: string;

  source?: string;

  summary?: string;
}

const SERIF = '"Source Serif 4 Variable"';

const FACES = [`400 1em ${SERIF}`, `600 1em ${SERIF}`, `italic 400 1em ${SERIF}`];
const RUNNING_HEAD_MAX = 60;

const WATERMARK = "/mark.png";

let removePrinted: (() => void) | undefined;

export async function printDocument(header: PrintHeader, content: ReactNode): Promise<void> {
  removePrinted?.();
  const host = document.createElement("div");
  host.id = "print-root";
  document.body.append(host);
  const root = createRoot(host);
  flushSync(() => root.render(<PrintPage header={header}>{content}</PrintPage>));

  const runningHead = document.createElement("style");
  runningHead.textContent = `@page { @top-left { content: ${cssString(shorten(header.title))} } @top-right { content: ${cssString(header.kind)} } }
    @page :first { @top-left { content: none } @top-right { content: none } }`;
  document.head.append(runningHead);
  const appTitle = document.title;
  document.title = `${header.title} · ${header.kind}`;
  const remove = () => {
    removeEventListener("afterprint", remove);
    root.unmount();
    host.remove();
    runningHead.remove();
    document.title = appTitle;
    removePrinted = undefined;
  };
  removePrinted = remove;
  addEventListener("afterprint", remove);
  const text = host.textContent ?? "";
  const images = [...host.querySelectorAll("img")].map((image) => image.decode());
  await Promise.all([...FACES.map((face) => document.fonts.load(face, text)), ...images]).catch(() => undefined);
  print();
}

function PrintPage({ header, children }: { header: PrintHeader; children: ReactNode }) {
  const date = new Intl.DateTimeFormat(uiLocale(), { dateStyle: "long" }).format(new Date());
  return (
    <article className={styles.document}>
      <img className={styles.watermark} src={WATERMARK} alt="" />
      <header className={styles.header}>
        <p className={styles.kind}>{header.kind}</p>
        <h1 className={styles.title}>{header.title}</h1>
        {header.source && <p className={styles.source}>{header.source}</p>}
        <p className={styles.summary}>{[header.summary, date].filter(Boolean).join(" · ")}</p>
      </header>
      {children}
    </article>
  );
}

export function PrintSection({ title, children }: { title?: ReactNode; children: ReactNode }) {
  const [first, ...rest] = Children.toArray(children);
  return (
    <section className={styles.section}>
      <div className={styles.keep}>
        {title && <h2 className={styles.heading}>{title}</h2>}
        {first}
      </div>
      {rest}
    </section>
  );
}

export function PrintEntry({ children }: { children: ReactNode }) {
  return <div className={styles.entry}>{children}</div>;
}

const cssString = (text: string) => `"${text.replace(/[\\"]/g, "\\$&").replace(/[\n\r\f]/g, " ")}"`;

function shorten(text: string): string {
  if (text.length <= RUNNING_HEAD_MAX) return text;
  const cut = text.slice(0, RUNNING_HEAD_MAX);
  const space = cut.lastIndexOf(" ");
  return `${space > RUNNING_HEAD_MAX / 2 ? cut.slice(0, space) : cut}…`;
}
