import { M3eCard } from "@m3e/react/card";
import { M3eAssistChip, M3eChipSet } from "@m3e/react/chips";
import { M3eIcon } from "@m3e/react/icon";
import { useEffect, useState } from "react";
import { WORD_ROUTE } from "../../app/nav";
import { usePush } from "../../app/TabStack";
import { useT } from "../../lib/i18n";
import { phrasesOf } from "./dictionary";
import { SOZLUK } from "./strings";

const MAX_PHRASES = 16;

export function Phrases({
  word,
  within,
  className,
  headerClassName,
}: {
  word: string;
  within: string[];
  className?: string | undefined;
  headerClassName?: string | undefined;
}) {
  const t = useT(SOZLUK);
  const [found, setFound] = useState<{ of: string; phrases: string[] } | null>(null);
  const push = usePush();

  useEffect(() => {
    let isCurrent = true;
    phrasesOf(word)
      .then((phrases) => isCurrent && setFound({ of: word, phrases }))
      .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, [word]);

  const starting = found?.of === word ? found.phrases : [];
  const phrases = [...new Set([...starting, ...within])].slice(0, MAX_PHRASES);
  if (phrases.length === 0) return null;
  return (
    <M3eCard variant="filled" className={className}>
      <h2 slot="header" className={`title-medium ${headerClassName ?? ""}`}>
        <M3eIcon name="link" />
        {t.phrases}
      </h2>
      <M3eChipSet slot="content">
        {phrases.map((phrase) => (
          <M3eAssistChip key={phrase} onClick={() => push(WORD_ROUTE, phrase)}>
            <span className="serif" lang="en">
              {phrase}
            </span>
          </M3eAssistChip>
        ))}
      </M3eChipSet>
    </M3eCard>
  );
}
