import { defineStrings, useT } from "../../lib/i18n";
import { useMode } from "../../lib/modes";
import { TappableText } from "../../ui/TappableText";
import { ARTICLES, type Meaning, type Noun } from "./dictionary";
import styles from "./WordScreen.module.css";

const POS_NAMES = defineStrings({
  tr: {
    noun: "isim",
    verb: "fiil",
    adjective: "sıfat",
    adverb: "zarf",
    preposition: "edat",
    postposition: "son edat",
    determiner: "belirleyici",
    pronoun: "zamir",
    conjunction: "bağlaç",
    article: "tanımlık",
    particle: "parçacık",
    interjection: "ünlem",
    numeral: "sayı",
    contraction: "kısaltma",
    phrase: "deyim",
  } as Record<string, string>,
  en: {},
});

const STRINGS = defineStrings({
  tr: { synonyms: "Eş anlamlılar", plural: "çoğul", genitive: "ilgi hâli", pluralOnly: "yalnız çoğul" },
  en: { synonyms: "Synonyms", plural: "plural", genitive: "genitive", pluralOnly: "plural only" },
});

export function PartOfSpeech({ pos }: { pos: string }) {
  const name = useT(POS_NAMES)[pos];
  return (
    <h3 className={`label-large ${styles.pos}`}>
      {name ?? pos}
      {name && <span className="muted"> · {pos}</span>}
    </h3>
  );
}

export function Meanings({ meanings }: { meanings: Meaning[] }) {
  const mode = useMode();
  const t = useT(STRINGS);
  const isMonolingual = mode.known === mode.learning;
  const text = (raw: string) => {
    const s = tidy(raw);
    return isMonolingual ? <TappableText text={s} /> : s;
  };
  return meanings.map((meaning) => (
    <div key={meaning.partOfSpeech} className={styles.meaning}>
      <PartOfSpeech pos={meaning.partOfSpeech} />
      <ol className={styles.definitions}>
        {meaning.definitions.slice(0, 5).map((d) => {
          const [example, translation] = d.example?.split(" — ") ?? [];
          return (
            <li key={d.definition} className="body-large serif">
              {text(d.definition)}
              {example && (
                <span className={styles.example} lang={mode.learning}>
                  <TappableText text={example} />
                  {translation && <span lang={mode.known}> — {translation}</span>}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {meaning.synonyms.length > 0 && (
        <p className="body-medium muted">
          {t.synonyms}:{" "}
          {meaning.synonyms.slice(0, 6).map((synonym, i) => (
            <span key={synonym}>
              {i > 0 && ", "}
              <TappableText text={synonym} />
            </span>
          ))}
        </p>
      )}
    </div>
  ));
}

export function Definitions({ meanings }: { meanings: Meaning[] }) {
  return (
    <div className={`selectable ${styles.panelBody} ${styles.definitionsMain}`}>
      <Meanings meanings={meanings} />
    </div>
  );
}

export function NounForms({ word, noun }: { word: string; noun: Noun }) {
  const t = useT(STRINGS);
  return (
    <p className={`body-large selectable ${styles.nounLine}`} lang="de">
      <span className="serif">
        {ARTICLES[noun.gender]} {word}
      </span>
      {noun.gender === "p" ? (
        <span className="label-medium muted"> · {t.pluralOnly}</span>
      ) : (
        noun.plural && (
          <span className="muted">
            {" "}
            · {t.plural} <span className="serif">die {noun.plural}</span>
          </span>
        )
      )}
      {noun.genitive && (
        <span className="muted">
          {" "}
          · {t.genitive}{" "}
          <span className="serif">
            {noun.gender === "f" ? "der" : "des"} {noun.genitive}
          </span>
        </span>
      )}
    </p>
  );
}

const tidy = (s: string) => s.replace(/\(\s+/g, "(").replace(/\s+\)/g, ")");
