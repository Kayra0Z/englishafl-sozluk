import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListAction } from "@m3e/react/list";
import { usePush, useScreen } from "../../app/TabStack";
import { useT } from "../../lib/i18n";
import { openInstall, useInstallMethod } from "../../lib/install";
import { useMode } from "../../lib/modes";
import { useSettings } from "../../lib/settings";
import { Screen } from "../../ui/Screen";
import { Section } from "../../ui/Section";
import { ownKeyFor } from "../ai/own";
import { BackupReminder } from "../listeler/ListsScreen";
import { readerSummary } from "../oku/ReaderSettings";
import { dictionaryVersion } from "../sozluk/dictionary";
import { useQuickLinks } from "../sozluk/quickLinks";
import { moveFocus } from "../sozluk/SearchScreen";
import { aiSummary } from "./AiSettings";
import { languageSummary } from "./LanguageSettings";
import { HUB_GROUPS, SETTINGS_PAGES, type SettingsSlug } from "./SettingsPage";
import styles from "./SettingsScreen.module.css";
import { SETTINGS } from "./strings";

export function SettingsScreen() {
  const t = useT(SETTINGS);
  const theme = useSettings((s) => s.theme);
  const uiLanguage = useSettings((s) => s.uiLanguage);
  const modeId = useSettings((s) => s.mode);
  const aiMode = useSettings((s) => s.aiMode);
  const aiProvider = useSettings((s) => s.aiProvider);
  const hasAiKey = useSettings((s) => ownKeyFor(s, s.aiProvider) !== "");
  const version = dictionaryVersion(useMode());
  const isOffline = useSettings((s) => s.offlineDictionary === version);
  const studyNew = useSettings((s) => s.studyNew);
  const readerTheme = useSettings((s) => s.readerTheme);
  const readerSize = useSettings((s) => s.readerSize);
  const installMethod = useInstallMethod();
  const linkCount = useQuickLinks().length;
  const push = usePush();
  const { child } = useScreen();
  const open = child?.route === "ayar" ? child.params[0] : undefined;

  const summaries: Record<SettingsSlug, string> = {
    dil: languageSummary(uiLanguage, modeId),
    gorunum: t.themes[theme],
    sozluk: `${isOffline ? t.offlineReady : t.offlineMissing} · ${t.links(linkCount)}`,
    okuma: readerSummary(readerTheme, readerSize),
    calisma: t.newPerDay(studyNew),
    ai: aiSummary(aiMode, aiProvider, hasAiKey),
    veriler: t.backupSummary,
    hakkinda: t.aboutSummary(__APP_VERSION__),
    baglantilar: "",
  };

  return (
    <Screen title={t.settings} size="large">
      {installMethod && (
        <Section>
          <M3eList className={styles.list}>
            <M3eListAction onClick={openInstall}>
              <M3eIcon slot="leading" name="install_mobile" />
              {t.install}
              <span slot="supporting-text">{t.installText}</span>
            </M3eListAction>
          </M3eList>
        </Section>
      )}
      <BackupReminder />
      {HUB_GROUPS.map((group) => (
        <Section key={group.pages[0]} title={group.title && t[group.title]}>
          <M3eList className={styles.list} onKeyDown={(e) => moveFocus(e)}>
            {group.pages.map((slug) => (
              <M3eListAction
                key={slug}
                aria-current={slug === open ? "true" : undefined}
                onClick={() => push("ayar", slug)}
              >
                <M3eIcon slot="leading" name={SETTINGS_PAGES[slug].icon} />
                {t.pages[slug]}
                <span slot="supporting-text">{summaries[slug]}</span>
                <M3eIcon slot="trailing" name="chevron_right" />
              </M3eListAction>
            ))}
          </M3eList>
        </Section>
      ))}
    </Screen>
  );
}
