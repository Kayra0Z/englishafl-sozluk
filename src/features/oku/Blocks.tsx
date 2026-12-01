import { M3eButton } from "@m3e/react/button";
import { Component, type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { useT } from "../../lib/i18n";
import type { Block, Mark, Run } from "./model";
import { encodeLocator } from "./position";
import styles from "./Reader.module.css";
import { READER } from "./strings";

const SAFE_HREF = /^(https?:|mailto:)/i;

function withMark(mark: Mark, node: ReactNode): ReactNode {
  switch (mark) {
    case "i":
      return <em>{node}</em>;
    case "b":
      return <strong>{node}</strong>;
    case "sup":
      return <sup>{node}</sup>;
    case "sub":
      return <sub>{node}</sub>;
    case "code":
      return <code>{node}</code>;
  }
}

function RunView({ run }: { run: Run }) {
  let node: ReactNode = run.text;
  for (const mark of run.marks ?? []) node = withMark(mark, node);
  if (run.note) {
    return (
      <button type="button" className={styles.link} data-note={encodeLocator(run.note)} aria-haspopup="dialog">
        {node}
      </button>
    );
  }
  if (run.to) {
    return (
      <button type="button" className={styles.link} data-to={encodeLocator(run.to)}>
        {node}
      </button>
    );
  }
  if (run.href && SAFE_HREF.test(run.href)) {
    return (
      <a href={run.href} target="_blank" rel="noopener noreferrer" className={styles.link}>
        {node}
      </a>
    );
  }
  return node;
}

function Runs({ runs }: { runs: Run[] }) {
  // biome-ignore lint/suspicious/noArrayIndexKey: intentional
  return runs.map((run, i) => <RunView key={i} run={run} />);
}

function BookImage({ image, alt }: { image: Blob; alt?: string }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    const url = URL.createObjectURL(image);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);
  return src ? <img src={src} alt={alt ?? ""} decoding="async" /> : null;
}

function listMarkers(blocks: Block[]): (string | undefined)[] {
  const counters: number[] = [];
  return blocks.map((block) => {
    if (block.type !== "listItem") {
      counters.length = 0;
      return undefined;
    }
    counters.length = block.depth + 1;
    counters[block.depth] = (counters[block.depth] ?? 0) + 1;
    return block.ordered ? `${counters[block.depth]}.` : "•";
  });
}

export function BlockView({ block, index, marker }: { block: Block; index: number; marker?: string }) {
  switch (block.type) {
    case "heading": {
      const Tag = `h${block.level}` as const;
      return (
        <Tag data-b={index}>
          <Runs runs={block.runs} />
        </Tag>
      );
    }
    case "paragraph":
      return (
        <p data-b={index}>
          <Runs runs={block.runs} />
        </p>
      );
    case "quote":
      return (
        <blockquote data-b={index}>
          <Runs runs={block.runs} />
        </blockquote>
      );
    case "listItem":
      return (
        <p
          data-b={index}
          className={styles.listItem}
          data-marker={marker}
          style={{ "--depth": block.depth } as CSSProperties}
        >
          <Runs runs={block.runs} />
        </p>
      );
    case "footnote":
      return (
        <aside data-b={index} className={styles.footnote}>
          <Runs runs={block.runs} />
        </aside>
      );
    case "preformatted":
      return <pre data-b={index}>{block.text}</pre>;
    case "image":
      return (
        <figure data-b={index}>
          <BookImage image={block.image} alt={block.alt} />
        </figure>
      );
    case "rule":
      return <hr data-b={index} />;
    case "table":
      return (
        <div data-b={index} className={styles.table}>
          <table>
            <tbody>
              {block.rows.map((row, r) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: intentional
                <tr key={r}>
                  {row.map((cell, c) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: intentional
                    <td key={c}>
                      <Runs runs={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export function SectionError({ index, onRetry }: { index: number; onRetry: () => void }) {
  const t = useT(READER);
  return (
    <section data-s={index} className={styles.section}>
      <div className={styles.sectionError}>
        <p className="body-large">{t.sectionFailed}</p>
        <M3eButton variant="tonal" onClick={onRetry}>
          {t.retry}
        </M3eButton>
      </div>
    </section>
  );
}

export class SectionBoundary extends Component<
  { index: number; blocks?: Block[]; onRetry: () => void; children: ReactNode },
  { hasFailed: boolean; blocks?: Block[] }
> {
  state: { hasFailed: boolean; blocks?: Block[] } = { hasFailed: false, blocks: this.props.blocks };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  static getDerivedStateFromProps(
    props: { blocks?: Block[] },
    state: { blocks?: Block[] },
  ): { hasFailed: boolean; blocks?: Block[] } | null {
    return props.blocks === state.blocks ? null : { hasFailed: false, blocks: props.blocks };
  }

  render() {
    if (!this.state.hasFailed) return this.props.children;
    return <SectionError index={this.props.index} onRetry={this.props.onRetry} />;
  }
}

export function SectionView({ index, blocks }: { index: number; blocks: Block[] }) {
  const markers = listMarkers(blocks);
  return (
    <section data-s={index} className={styles.section}>
      {blocks.map((block, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: intentional
        <BlockView key={i} block={block} index={i} marker={markers[i]} />
      ))}
    </section>
  );
}
