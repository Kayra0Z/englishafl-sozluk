import { M3eButton } from "@m3e/react/button";
import { M3eDialog } from "@m3e/react/dialog";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListAction, M3eListItem } from "@m3e/react/list";
import { M3eLinearProgressIndicator } from "@m3e/react/progress-indicator";
import { M3eSwitch } from "@m3e/react/switch";
import type { M3eSwitchElement } from "@m3e/web/switch";
import { useEffect, useRef, useState } from "react";
import { nav, useCloseOnBack } from "../../app/nav";
import { usePush } from "../../app/TabStack";
import {
  type Backup,
  type BookArchive,
  backupFileName,
  createBackup,
  createBookBackup,
  parseBackup,
  parseZipBackup,
  restoreBackup,
  restoreBooks,
  summarize,
} from "../../lib/backup";
import {
  clearAllOriginalFiles,
  clearDisposableCache,
  requestPersistence,
  type StorageBreakdown,
  type StorageInfo,
  storageBreakdown,
  storageInfo,
  useBookCount,
  writeErrorMessage,
} from "../../lib/db";
import { tOf, uiLocale, useT } from "../../lib/i18n";
import { LANGUAGE_NAMES } from "../../lib/languages";
import { useMode } from "../../lib/modes";
import { notify, saveFile, useIsOnline } from "../../lib/platform";
import { type ModeId, useSettings } from "../../lib/settings";
import { Choice } from "../../ui/Choice";
import { Screen } from "../../ui/Screen";
import { EmptyState, Section } from "../../ui/Section";
import { ReaderSettings } from "../oku/ReaderSettings";
import { dictionaryVersion, downloadDictionary } from "../sozluk/dictionary";
import { useQuickLinks } from "../sozluk/quickLinks";
import { About } from "./About";
import { AiSettings } from "./AiSettings";
import { LanguageSettings } from "./LanguageSettings";
import { LinksManager } from "./LinksManager";
import styles from "./SettingsScreen.module.css";
import { SETTINGS } from "./strings";

function Appearance() {
  const t = useT(SETTINGS);
  const haptics = useSettings((s) => s.haptics);
  const set = useSettings((s) => s.set);
  return (
    <>
      <Section title={t.theme}>
        <Choice
          setting="theme"
          label={t.look}
          options={[
            { value: "auto", label: t.themes.auto, icon: "brightness_auto" },
            { value: "light", label: t.themes.light, icon: "light_mode" },
            { value: "dark", label: t.themes.dark, icon: "dark_mode" },
          ]}
        />
      </Section>
      <Section title={t.interaction}>
        <M3eList className={styles.list}>
          <M3eListItem>
            <M3eIcon slot="leading" name="vibration" />
            {t.haptics}
            <span slot="supporting-text">{t.hapticsText}</span>
            <M3eSwitch
              slot="trailing"
              aria-label={t.haptics}
              checked={haptics}
              onChange={(e) => set("haptics", (e.currentTarget as M3eSwitchElement).checked)}
            />
          </M3eListItem>
        </M3eList>
      </Section>
    </>
  );
}

function Dictionary() {
  const t = useT(SETTINGS);
  const linkCount = useQuickLinks().length;
  const push = usePush();
  return (
    <>
      <Section title={t.pages.baglantilar}>
        <M3eList className={styles.list}>
          <M3eListAction onClick={() => push("ayar", "baglantilar")}>
            <M3eIcon slot="leading" name="link" />
            {t.pages.baglantilar}
            <span slot="supporting-text">{t.linksOnPage(linkCount)}</span>
            <M3eIcon slot="trailing" name="chevron_right" />
          </M3eListAction>
        </M3eList>
      </Section>
      <OfflineDictionary />
    </>
  );
}

const OFFLINE_SIZE: Record<ModeId, { download: string; stored: string }> = {
  "tr-en": { download: "11 MB", stored: "40 MB" },
  "en-en": { download: "5 MB", stored: "16 MB" },
  "en-de": { download: "3 MB", stored: "11 MB" },
};

type DownloadState = { status: "idle" } | { status: "running"; done: number; total: number } | { status: "error" };

function OfflineDictionary() {
  const t = useT(SETTINGS);
  const saved = useSettings((s) => s.offlineDictionary);
  const set = useSettings((s) => s.set);
  const [state, setState] = useState<DownloadState>({ status: "idle" });
  const abort = useRef<AbortController>(null);
  const mode = useMode();
  const version = dictionaryVersion(mode);
  const size = OFFLINE_SIZE[mode.id];
  const isCurrent = saved === version;
  const isOnline = useIsOnline();

  useEffect(() => () => abort.current?.abort(), []);

  const download = async () => {
    abort.current = new AbortController();
    setState({ status: "running", done: 0, total: 1 });
    try {
      await downloadDictionary((done, total) => setState({ status: "running", done, total }), abort.current.signal);
      set("offlineDictionary", version);
      void requestPersistence();
      setState({ status: "idle" });
      notify(tOf(SETTINGS).offlineDone);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setState({ status: "error" });
    }
  };

  return (
    <Section title={t.offline}>
      <M3eList className={styles.list}>
        {state.status === "running" ? (
          <M3eListItem>
            <M3eIcon slot="leading" name="download" />
            {t.downloading(Math.round((100 * state.done) / state.total))}
            <M3eLinearProgressIndicator slot="supporting-text" value={state.done} max={state.total} />
            <M3eButton slot="trailing" variant="text" onClick={() => abort.current?.abort()}>
              {t.stop}
            </M3eButton>
          </M3eListItem>
        ) : (
          <M3eListAction
            onClick={isCurrent || !isOnline ? undefined : () => void download()}
            disabled={isCurrent || !isOnline}
          >
            <M3eIcon slot="leading" name={isCurrent ? "offline_pin" : "download"} />
            {t.offlineDictionary}
            <span slot="supporting-text">
              {state.status === "error"
                ? t.downloadStopped
                : !isCurrent && !isOnline
                  ? t.needsConnection
                  : isCurrent
                    ? t.onDevice(size.stored)
                    : saved
                      ? t.newVersion(size.download)
                      : t.downloadAll(size.download, size.stored)}
            </span>
          </M3eListAction>
        )}
      </M3eList>
    </Section>
  );
}

function Reading() {
  return (
    <Section>
      <ReaderSettings />
    </Section>
  );
}

function Study() {
  const t = useT(SETTINGS);
  const speaks = useSettings((s) => s.studySpeak);
  const set = useSettings((s) => s.set);
  const mode = useMode();
  const names = useT(LANGUAGE_NAMES);

  const [word, meaning] =
    mode.known === mode.learning ? [t.word, t.definition] : [names[mode.learning], names[mode.known]];
  return (
    <>
      <Section title={t.cards}>
        <Choice
          setting="studyDirection"
          label={t.cardDirection}
          options={[
            { value: "word", label: `${word} → ${meaning.toLocaleLowerCase(uiLocale())}` },
            { value: "meaning", label: `${meaning} → ${word.toLocaleLowerCase(uiLocale())}` },
            { value: "mixed", label: t.mixed },
          ]}
        />
        <M3eList className={styles.list}>
          <M3eListItem>
            <M3eIcon slot="leading" name="volume_up" />
            {t.speakWord}
            <span slot="supporting-text">{t.speakWordText}</span>
            <M3eSwitch
              slot="trailing"
              aria-label={t.speakWord}
              checked={speaks}
              onChange={(e) => set("studySpeak", (e.currentTarget as M3eSwitchElement).checked)}
            />
          </M3eListItem>
        </M3eList>
      </Section>
      <Section title={t.dailyLimits}>
        <Choice
          setting="studyNew"
          label={t.newPerDayLabel}
          options={[
            { value: "0", label: t.reviewsOnly },
            { value: "10", label: "10" },
            { value: "20", label: "20" },
            { value: "40", label: "40" },
          ]}
        />
        <Choice
          setting="studyReviews"
          label={t.reviewsPerDay}
          options={[
            { value: "100", label: "100" },
            { value: "200", label: "200" },
            { value: "all", label: t.unlimited },
          ]}
        />
        <p className={`body-medium muted ${styles.hint}`}>{t.studyHint}</p>
      </Section>
    </>
  );
}

const formatBytes = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toLocaleString(uiLocale(), { maximumFractionDigits: 1 })} MB`;

function Data() {
  const t = useT(SETTINGS);
  const [storage, setStorage] = useState<StorageInfo | null>();
  const [breakdown, setBreakdown] = useState<StorageBreakdown>();
  const [pending, setPending] = useState<{ backup: Backup; archive?: BookArchive }>();
  const [isBusy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const bookCount = useBookCount() ?? 0;

  const refresh = () => {
    void storageInfo().then(setStorage);
    void storageBreakdown()
      .then(setBreakdown)
      .catch(() => undefined);
  };
  useEffect(refresh, []);

  const protect = async () => {
    const granted = await requestPersistence();
    notify(granted ? t.protected : t.notProtected);
    refresh();
  };

  const clearOriginals = async () => {
    if (isBusy) return;
    setBusy(true);
    try {
      const removed = await clearAllOriginalFiles();
      notify(t.originalsCleared(removed));
      refresh();
    } catch (error) {
      notify(writeErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const clearCache = async () => {
    if (isBusy) return;
    setBusy(true);
    try {
      await clearDisposableCache();
      notify(t.cacheCleared);
      refresh();
    } finally {
      setBusy(false);
    }
  };

  const backUp = async () => {
    if (isBusy) return;
    setBusy(true);
    try {
      const backup = await createBackup();
      saveFile(backupFileName(new Date()), JSON.stringify(backup), "application/json");
      useSettings.getState().set("lastBackupAt", Date.now());
    } catch {
      notify(t.backupFailed);
    } finally {
      setBusy(false);
    }
  };

  const backUpWithBooks = async () => {
    if (isBusy) return;
    setBusy(true);
    try {
      saveFile(backupFileName(new Date(), "zip"), await createBookBackup(), "application/zip");
      useSettings.getState().set("lastBackupAt", Date.now());
    } catch {
      notify(t.backupFailed);
    } finally {
      setBusy(false);
    }
  };

  const pick = async (file: File | undefined) => {
    if (!file || isBusy) return;
    const bytes = new Uint8Array(await file.arrayBuffer().catch(() => new ArrayBuffer(0)));
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    if (isZip) {
      const parsed = await parseZipBackup(bytes);
      if (parsed.ok) setPending({ backup: parsed.backup, archive: parsed.archive });
      else notify(parsed.message);
      return;
    }
    const parsed = parseBackup(new TextDecoder().decode(bytes));
    if (parsed.ok) setPending({ backup: parsed.backup });
    else notify(parsed.message);
  };

  const restore = async (mode: "merge" | "replace") => {
    if (!pending || isBusy) return;
    const target = pending;
    setPending(undefined);
    setBusy(true);
    try {
      await restoreBackup(target.backup, mode);
      const books = target.archive && (await restoreBooks(target.archive, mode));
      notify(t.restored(books ?? 0));
    } catch (error) {
      notify(writeErrorMessage(error));
    } finally {
      setBusy(false);
    }
    refresh();
  };

  return (
    <>
      <Section title={t.storage}>
        <M3eList className={styles.list}>
          <M3eListItem>
            <M3eIcon slot="leading" name="storage" />
            {storage ? t.used(formatBytes(storage.usage)) : t.usedSpace}
            <span slot="supporting-text">
              {storage === undefined
                ? t.measuring
                : storage === null
                  ? t.noStorageInfo
                  : storage.isPersisted
                    ? t.persisted
                    : t.notPersisted}
            </span>
          </M3eListItem>
          {breakdown && (
            <M3eListItem>
              <M3eIcon slot="leading" name="inventory_2" />
              {t.breakdownTitle}
              <span slot="supporting-text">
                {t.breakdownSummary(breakdown.lists, breakdown.words, breakdown.books)}
              </span>
            </M3eListItem>
          )}
          {storage && !storage.isPersisted && (
            <M3eListAction onClick={() => void protect()}>
              <M3eIcon slot="leading" name="shield" />
              {t.protect}
              <span slot="supporting-text">{t.protectText}</span>
            </M3eListAction>
          )}
          {breakdown && breakdown.originalFilesCount > 0 && (
            <M3eListAction disabled={isBusy} onClick={() => void clearOriginals()}>
              <M3eIcon slot="leading" name="cleaning_services" />
              {t.clearOriginals}
              <span slot="supporting-text">
                {t.clearOriginalsText(breakdown.originalFilesCount, formatBytes(breakdown.originalFilesBytes))}
              </span>
            </M3eListAction>
          )}
          {breakdown && breakdown.cacheCount > 0 && (
            <M3eListAction disabled={isBusy} onClick={() => void clearCache()}>
              <M3eIcon slot="leading" name="delete_sweep" />
              {t.clearCache}
              <span slot="supporting-text">{t.clearCacheText(breakdown.cacheCount)}</span>
            </M3eListAction>
          )}
        </M3eList>
      </Section>
      <Section title={t.backup}>
        <M3eList className={styles.list}>
          <M3eListAction disabled={isBusy} onClick={() => void backUp()}>
            <M3eIcon slot="leading" name="backup" />
            {isBusy ? t.working : t.backUp}
            <span slot="supporting-text">{t.backUpText}</span>
          </M3eListAction>
          {bookCount > 0 && (
            <M3eListAction disabled={isBusy} onClick={() => void backUpWithBooks()}>
              <M3eIcon slot="leading" name="library_books" />
              {isBusy ? t.working : t.backUpBooks}
              <span slot="supporting-text">{t.backUpBooksText(bookCount)}</span>
            </M3eListAction>
          )}
          <M3eListAction disabled={isBusy} onClick={() => fileInput.current?.click()}>
            <M3eIcon slot="leading" name="restore" />
            {t.restore}
            <span slot="supporting-text">{t.restoreText}</span>
          </M3eListAction>
        </M3eList>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json,application/zip,.zip"
          hidden
          onChange={(e) => {
            void pick(e.currentTarget.files?.[0]);
            e.currentTarget.value = "";
          }}
        />
      </Section>
      <RestoreDialog pending={pending} onCancel={() => setPending(undefined)} onRestore={(m) => void restore(m)} />
    </>
  );
}

function RestoreDialog({
  pending,
  onCancel,
  onRestore,
}: {
  pending?: { backup: Backup; archive?: BookArchive };
  onCancel: () => void;
  onRestore: (mode: "merge" | "replace") => void;
}) {
  const t = useT(SETTINGS);
  const isOpen = pending !== undefined;
  useCloseOnBack(isOpen, onCancel);
  const counts = pending && summarize(pending.backup, pending.archive);
  const date = pending && new Date(pending.backup.exportedAt).toLocaleDateString(uiLocale(), { dateStyle: "long" });
  const hasBooks = pending?.archive !== undefined;
  return (
    <M3eDialog open={isOpen} onClosed={onCancel} className={styles.dialog}>
      <span slot="header">{t.restoreTitle}</span>
      {counts && (
        <div className={styles.dialogBody}>
          <p className="body-medium">
            {t.restoreSummary(date ?? "", counts.lists, counts.words, hasBooks ? counts.books : undefined)}
          </p>
          <p className="body-medium muted">
            <strong>{t.merge}</strong> {t.mergeText} <strong>{t.replace}</strong> {t.replaceText(hasBooks)}
          </p>
        </div>
      )}
      <div slot="actions">
        <M3eButton variant="text" onClick={onCancel}>
          {t.cancel}
        </M3eButton>
        <M3eButton variant="text" onClick={() => onRestore("replace")}>
          {t.replace}
        </M3eButton>
        <M3eButton variant="text" onClick={() => onRestore("merge")}>
          {t.merge}
        </M3eButton>
      </div>
    </M3eDialog>
  );
}

export const SETTINGS_PAGES = {
  dil: { icon: "translate", Content: LanguageSettings },
  gorunum: { icon: "palette", Content: Appearance },
  sozluk: { icon: "dictionary", Content: Dictionary },
  okuma: { icon: "menu_book", Content: Reading },
  calisma: { icon: "school", Content: Study },
  ai: { icon: "auto_awesome", Content: AiSettings },
  veriler: { icon: "storage", Content: Data },
  hakkinda: { icon: "info", Content: About },
  baglantilar: { icon: "link", Content: LinksManager },
} as const;
export type SettingsSlug = keyof typeof SETTINGS_PAGES;

export const HUB_GROUPS: readonly { title?: "features" | "app"; pages: readonly SettingsSlug[] }[] = [
  { pages: ["dil", "gorunum"] },
  { title: "features", pages: ["sozluk", "okuma", "calisma", "ai"] },
  { title: "app", pages: ["veriler", "hakkinda"] },
];
export const isSettingsSlug = (s: string | undefined): s is SettingsSlug => s !== undefined && s in SETTINGS_PAGES;

export function SettingsPage({ params }: { params: string[] }) {
  const t = useT(SETTINGS);
  const slug = params[0];
  if (!isSettingsSlug(slug)) {
    return (
      <Screen title={t.settings}>
        <EmptyState icon="settings" title={t.pageNotFound} description={t.pageNotFoundText}>
          <M3eButton variant="tonal" onClick={() => nav.pop()}>
            {t.goBack}
          </M3eButton>
        </EmptyState>
      </Screen>
    );
  }
  const { Content } = SETTINGS_PAGES[slug];
  return (
    <Screen title={t.pages[slug]}>
      <Content />
    </Screen>
  );
}
