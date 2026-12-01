import { M3eCard } from "@m3e/react/card";
import { M3eIcon } from "@m3e/react/icon";
import { useEffect, useState } from "react";
import { useT } from "../../lib/i18n";
import { TappableText } from "../../ui/TappableText";
import { type Example, loadExamples } from "./examples";
import { SOZLUK } from "./strings";
import styles from "./Yours.module.css";

export function Examples({
  word,
  forms,
  showTranslation = true,
  className,
  headerClassName,
}: {
  word: string;
  forms: readonly string[];

  showTranslation?: boolean;
  className?: string | undefined;
  headerClassName?: string | undefined;
}) {
  const t = useT(SOZLUK);
  const [found, setFound] = useState<{ of: string; rows: Example[] } | null>(null);

  const formsKey = forms.join("|");

  useEffect(() => {
    let isCurrent = true;
    loadExamples(word, formsKey ? formsKey.split("|") : [])
      .then((rows) => isCurrent && setFound({ of: word, rows }))
      .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, [word, formsKey]);

  if (found?.of !== word || found.rows.length === 0) return null;
  return (
    <M3eCard variant="filled" className={className}>
      <h2 slot="header" className={`title-medium ${headerClassName ?? ""}`}>
        <M3eIcon name="format_quote" />
        {t.examples}
      </h2>
      <div slot="content" className={styles.examples}>
        {found.rows.map(([english, turkish]) => (
          <div key={english} className={`selectable ${styles.example}`}>
            <p className="body-large serif" lang="en">
              <TappableText text={english} />
            </p>
            {showTranslation && turkish && <p className="body-medium muted">{turkish}</p>}
          </div>
        ))}
      </div>
    </M3eCard>
  );
}
