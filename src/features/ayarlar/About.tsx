import { M3eButton } from "@m3e/react/button";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListAction, M3eListItem } from "@m3e/react/list";
import { useEffect, useState } from "react";
import { uiLocale, useT } from "../../lib/i18n";
import { useMode } from "../../lib/modes";
import type { ModeId } from "../../lib/settings";
import { Section } from "../../ui/Section";
import { loadMeta } from "../sozluk/dictionary";
import styles from "./About.module.css";
import settingsStyles from "./SettingsScreen.module.css";
import { SETTINGS } from "./strings";

const SITE_URL = "https://englishafl.site";
const CHANNEL_URL = "https://t.me/englishafl";
const CHAT_URL = "https://t.me/englishaflchat";
const FEEDBACK_URL = "https://t.me/dreampiuv";

const ENGLISH: readonly ModeId[] = ["tr-en", "en-en"];

type SourceKey = keyof (typeof SETTINGS)["en"]["sources"];
const DATA_SOURCES: readonly { name: string; key: SourceKey; modes?: readonly ModeId[] }[] = [
  { name: "EnglishAFL YDT/YDS Derlemi", key: "englishaflExam", modes: ["tr-en"] },
  { name: "CEFR-J · Octanove", key: "cefr", modes: ENGLISH },
  { name: "NAWL (New Academic Word List)", key: "nawl", modes: ENGLISH },
  { name: "Wiktionary · kaikki.org", key: "wiktionary", modes: ["en-en", "en-de"] },
  { name: "FrequencyWords", key: "frequencyWords", modes: ["en-de"] },
  { name: "Project Gutenberg", key: "gutenberg", modes: ENGLISH },
  { name: "Wikipedia · Simple English Wikipedia", key: "wikipedia", modes: ENGLISH },
  { name: "Wikinews · Wikivoyage", key: "wikinews", modes: ENGLISH },
  { name: "PLOS", key: "plos", modes: ENGLISH },
  { name: "Tatoeba", key: "tatoeba", modes: ENGLISH },
  { name: "wordfreq", key: "wordfreq", modes: ENGLISH },
  { name: "CMUdict (ipa-dict)", key: "cmudict", modes: ENGLISH },
  { name: "AGID", key: "agid", modes: ENGLISH },
  { name: "WordNet", key: "wordnet", modes: ENGLISH },
  { name: "Lemmatization lists", key: "lemmas", modes: ENGLISH },
  { name: "Open English WordNet", key: "oewn", modes: ENGLISH },
  { name: "Wikimedia Commons · Wiktionary", key: "commons" },
  { name: "Source Serif 4", key: "sourceSerif" },
  { name: "Atkinson Hyperlegible Next", key: "atkinson" },
  { name: "OpenDyslexic", key: "openDyslexic" },
  { name: "Material Symbols", key: "symbols" },
  { name: "Readability", key: "readability" },
  { name: "PDF.js", key: "pdfjs" },
];

const open = (url: string) => window.open(url, "_blank", "noopener");

export function About() {
  const t = useT(SETTINGS);
  const [wordCount, setWordCount] = useState<number>();
  const mode = useMode();
  const isOurs = (source: (typeof DATA_SOURCES)[number]) => !source.modes || source.modes.includes(mode.id);
  const ours = DATA_SOURCES.filter(isOurs);
  const others = DATA_SOURCES.filter((source) => !isOurs(source));

  useEffect(() => {
    loadMeta(mode)
      .then((meta) => setWordCount(meta.count))
      .catch(() => undefined);
  }, [mode]);

  return (
    <>
      <Section>
        <div className={styles.app}>
          <img className={styles.icon} src="/icon-192.png" alt="" width={56} height={56} />
          <div>
            <p className="title-large serif">EnglishAFL Sözlük</p>
            <p className="body-medium muted">
              {t.version(__APP_VERSION__, wordCount ? wordCount.toLocaleString(uiLocale()) : "")}
            </p>
          </div>
        </div>
      </Section>

      <Section>
        <div className={styles.channel}>
          <M3eIcon name="campaign" />
          <p className="title-medium">{t.channelTitle}</p>
          <p className="body-medium">{t.channelText}</p>
          <M3eButton variant="filled" className={styles.channelButton} onClick={() => open(CHANNEL_URL)}>
            <M3eIcon slot="icon" name="send" />
            {t.channelJoin}
          </M3eButton>
        </div>
        <M3eList className={settingsStyles.list}>
          <M3eListAction onClick={() => open(SITE_URL)}>
            <M3eIcon slot="leading" name="public" />
            {t.siteLink}
            <span slot="supporting-text">{t.siteLinkText}</span>
            <M3eIcon slot="trailing" name="open_in_new" />
          </M3eListAction>
          <M3eListAction onClick={() => open(CHAT_URL)}>
            <M3eIcon slot="leading" name="forum" />
            {t.chatLink}
            <span slot="supporting-text">{t.chatLinkText}</span>
            <M3eIcon slot="trailing" name="open_in_new" />
          </M3eListAction>
          <M3eListAction onClick={() => open(FEEDBACK_URL)}>
            <M3eIcon slot="leading" name="chat" />
            {t.feedback}
            <span slot="supporting-text">{t.feedbackText}</span>
            <M3eIcon slot="trailing" name="open_in_new" />
          </M3eListAction>
        </M3eList>
      </Section>

      <Section title={t.privacy}>
        <ul className={styles.privacy}>
          {t.privacyItems.map((item) => (
            <li key={item.icon}>
              <M3eIcon name={item.icon} className={styles.privacyIcon} />
              <span className="body-medium">{item.text}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t.dataSources}>
        <M3eList className={settingsStyles.list}>
          {ours.map((source) => (
            <M3eListItem key={source.name}>
              {source.name}
              <span slot="supporting-text">{t.sources[source.key]}</span>
            </M3eListItem>
          ))}
        </M3eList>
        <p className={`body-small muted ${styles.note}`}>{t.licenseNote}</p>
      </Section>
      <Section title={t.otherModes}>
        <M3eList className={settingsStyles.list}>
          {others.map((source) => (
            <M3eListItem key={source.name}>
              {source.name}
              <span slot="supporting-text">{t.sources[source.key]}</span>
            </M3eListItem>
          ))}
        </M3eList>
      </Section>
    </>
  );
}
