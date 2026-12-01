import { M3eButton } from "@m3e/react/button";
import { M3eCard } from "@m3e/react/card";
import { M3eDivider } from "@m3e/react/divider";
import { M3eIcon } from "@m3e/react/icon";
import { useT } from "../../lib/i18n";
import { useIsOnline } from "../../lib/platform";
import { TappableTerm } from "../../ui/TappableText";
import styles from "./ExamCard.module.css";
import { type ExamEntry, examKitUrl, examParts } from "./exam";
import { SOZLUK } from "./strings";

interface Props {
  entry: ExamEntry;
  className: string | undefined;
  headerClassName: string | undefined;
}

export function ExamCard({ entry, className, headerClassName }: Props) {
  const t = useT(SOZLUK);
  const isOnline = useIsOnline();
  const kitLink = examKitUrl(entry.kits);
  const stat = entry.papers ? t.examPapers(entry.papers) : entry.asked ? t.examAsked(entry.asked) : undefined;

  return (
    <M3eCard variant="filled" className={className}>
      <div slot="header" className={`${headerClassName ?? ""} ${styles.header}`}>
        <M3eIcon name="school" />
        <h2 className="title-medium">{t.examTitle}</h2>
        {stat && <span className={`label-small ${styles.stat}`}>{stat}</span>}
      </div>

      <div slot="content" className={styles.body}>
        {(entry.eq || entry.pattern) && (
          <div className={styles.meta}>
            {entry.eq && (
              <p className="body-medium">
                <span className="label-medium muted">{t.examEquivalent}</span>{" "}
                <span className="serif selectable" lang="en">
                  <TappableTerm text={entry.eq} lang="en" />
                </span>
              </p>
            )}
            {entry.pattern && (
              <p className="body-medium">
                <span className="label-medium muted">{t.pattern}</span>{" "}
                <span className="serif selectable" lang="en">
                  {entry.pattern}
                </span>
              </p>
            )}
          </div>
        )}

        <ol className={styles.senses}>
          {entry.senses.map((sense) => (
            <li key={`${sense.pos}-${sense.tr}`} className={styles.sense}>
              <div className={styles.meaningRow}>
                <span className="title-small serif selectable">{sense.tr}</span>
                {sense.pos && (
                  <span className={`label-small muted ${styles.pos}`}>{t.examPos[sense.pos] ?? sense.pos}</span>
                )}
              </div>
              {sense.example && (
                <p className={`body-medium serif selectable ${styles.example}`} lang="en">
                  {examParts(sense.example).map((part) =>
                    part.bold ? (
                      <strong key={`${part.start}:${part.text}`} className={styles.highlight}>
                        {part.text}
                      </strong>
                    ) : (
                      <span key={`${part.start}:${part.text}`}>{part.text}</span>
                    ),
                  )}
                </p>
              )}
              {sense.synonyms.length > 0 && (
                <p className={`body-small ${styles.syns}`} lang="en">
                  <span className="label-small muted">{t.examSynonyms}</span>{" "}
                  {sense.synonyms.map((syn, j) => (
                    <span key={syn}>
                      <TappableTerm text={syn} lang="en" />
                      {j < sense.synonyms.length - 1 && <span className={styles.sep}>, </span>}
                    </span>
                  ))}
                </p>
              )}
            </li>
          ))}
        </ol>

        {entry.note && (
          <p className={`body-medium selectable ${styles.note}`}>
            <M3eIcon name="info" className={styles.noteIcon} />
            <span>{entry.note}</span>
          </p>
        )}

        {entry.family.length > 0 && (
          <p className={`body-medium ${styles.family}`} lang="en">
            <span className="label-medium muted">{t.examFamily}</span>{" "}
            {entry.family.map((item, j) => (
              <span key={item} className="serif">
                <TappableTerm text={item} lang="en" />
                {j < entry.family.length - 1 && <span className={styles.sep}> · </span>}
              </span>
            ))}
          </p>
        )}

        <M3eDivider />
        <div className={styles.footer}>
          <span className="body-small muted">{t.examSource}</span>
          <M3eButton
            variant="text"
            size="small"
            disabled={!isOnline}
            href={kitLink.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t.examOpenKit}
            <M3eIcon slot="trailing-icon" name="open_in_new" />
          </M3eButton>
        </div>
      </div>
    </M3eCard>
  );
}
