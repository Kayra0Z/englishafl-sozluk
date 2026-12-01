import { type PeekLang, peek } from "./peek";
import styles from "./TappableText.module.css";

const segmenter = new Intl.Segmenter("en", { granularity: "word" });

export function TappableText({ text }: { text: string }) {
  return [...segmenter.segment(text)].map(({ segment, index }) =>
    /\p{L}/u.test(segment) ? (
      <button
        key={index}
        type="button"
        data-tappable
        aria-haspopup="dialog"
        className={styles.word}
        onClick={(e) => peek.open(segment, e)}
      >
        {segment}
      </button>
    ) : (
      segment
    ),
  );
}

export function TappableTerm({ text, lang }: { text: string; lang: PeekLang }) {
  return (
    <button
      type="button"
      data-tappable
      aria-haspopup="dialog"
      className={styles.word}
      onClick={(e) => peek.open(text, e, lang)}
    >
      {text}
    </button>
  );
}
