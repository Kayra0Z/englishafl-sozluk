import { M3eButton } from "@m3e/react/button";
import { M3eCard } from "@m3e/react/card";
import { M3eAssistChip, M3eChipSet } from "@m3e/react/chips";
import { M3eDivider } from "@m3e/react/divider";
import { M3eExpansionPanel } from "@m3e/react/expansion-panel";
import { M3eIcon } from "@m3e/react/icon";
import { M3eIconButton } from "@m3e/react/icon-button";
import { M3eList, M3eListAction } from "@m3e/react/list";
import { M3eLoadingIndicator } from "@m3e/react/loading-indicator";
import { M3eMenu, M3eMenuItem, M3eMenuItemRadio, M3eMenuTrigger } from "@m3e/react/menu";
import { M3eSplitButton } from "@m3e/react/split-button";
import { useEffect, useId, useState } from "react";
import { WORD_ROUTE } from "../../app/nav";
import { usePush, useScreen } from "../../app/TabStack";
import { useWordReadings } from "../../lib/db";
import { useT } from "../../lib/i18n";
import { BOOT_SPACE, hasFeature, useMode } from "../../lib/modes";
import { notify, saveFile, useIsOnline } from "../../lib/platform";
import { type Accent, useSettings } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import { useMorph } from "../../ui/morph";
import { Screen } from "../../ui/Screen";
import { EmptyState } from "../../ui/Section";
import { COMMON } from "../../ui/strings";
import { TappableTerm } from "../../ui/TappableText";
import { useLongPress } from "../../ui/useLongPress";
import { AiAnalysis } from "../ai/AiAnalysis";
import { openBookAt } from "../oku/library";
import { Definitions, Meanings, NounForms } from "./Definitions";
import { type DictionaryEntry, isCommon, type TranslationGroup } from "./dictionary";
import { ExamCard } from "./ExamCard";
import { Examples } from "./ExampleSentences";
import { type EnglishEntry, loadEnglish } from "./english";
import { type CefrLevel, type ExamEntry, loadCefr, loadExam } from "./exam";
import { describeForm, shortFormLabel, usePosLabels } from "./lemma";
import { OtherSpaceWord } from "./OtherSpaceWord";
import { Phrases } from "./Phrases";
import { SpeakIcon, useSpeakLabel } from "./Pronounce";
import { linkUrl, useQuickLinks } from "./quickLinks";
import { SaveButton } from "./saved";
import { useBackToSearch } from "./searchBox";
import { preparePronunciation, pronounce } from "./speech";
import { SOZLUK } from "./strings";
import { useEntry } from "./useEntry";
import styles from "./WordScreen.module.css";
import { Yours } from "./Yours";

export const EnglishWord = ({ params }: { params: string[] }) =>
  BOOT_SPACE === "en" ? <WordScreen params={params} /> : <OtherSpaceWord word={params[0] ?? ""} space="en" />;

export const GermanWord = ({ params }: { params: string[] }) =>
  BOOT_SPACE === "de" ? <WordScreen params={params} /> : <OtherSpaceWord word={params[0] ?? ""} space="de" />;

export function WordScreen({ params }: { params: string[] }) {
  const t = useT(SOZLUK);
  const common = useT(COMMON);
  const word = params[0] ?? "";
  const { state, retry } = useEntry(word);

  const headword = state.status === "ready" ? state.entry.word : word;
  const mode = useMode();
  const hasPanel = hasFeature(mode, "englishPanel");
  const hasExam = hasFeature(mode, "exam");
  const english = useEnglish(hasPanel ? headword : "");
  const examEntry = useExam(hasExam ? headword : "");
  const cefr = useCefr(mode.learning === "en" ? headword : "", examEntry?.level);
  const backToSearch = useBackToSearch();
  const { isActive } = useScreen();

  const isMorphTarget = useMorph((s) => s.word) === headword && isActive;
  const copyHeadword = () =>
    navigator.clipboard.writeText(headword).then(
      () => notify(t.copied(headword)),
      () => notify(t.copyFailed),
    );
  const { wasLong, ...press } = useLongPress(
    () => void copyHeadword(),
    () => void copyHeadword(),
  );
  const englishEntry = english.state.status === "ready" ? english.state.entry : undefined;
  const shareMenu = `share-${useId().replace(/[^\w-]/g, "")}`;

  const shareText = async () => {
    const summary = state.status === "ready" ? state.entry.summary.join(", ") : "";
    const text = summary ? `${headword}: ${summary}` : headword;
    if (navigator.share) {
      await navigator.share({ title: headword, text }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(text).then(
      () => notify(t.copiedToClipboard),
      () => notify(t.copyFailed),
    );
  };

  const shareImage = async () => {
    if (state.status !== "ready") return;
    try {
      const { renderShareCard } = await import("./shareCard");
      const blob = await renderShareCard(state.entry, {
        ipaGb: englishEntry?.ipaGb ?? state.entry.ipaGb,
        exam: examEntry,
        cefr,
      });
      const file = new File([blob], `${headword}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: headword }).catch(() => undefined);
      } else {
        saveFile(file.name, blob, "image/png");
      }
    } catch {
      notify(t.imageFailed);
    }
  };

  const actions = (
    <>
      <SaveButton word={headword} />
      <IconButton label={t.share}>
        <M3eIcon name="share" />
        <M3eMenuTrigger htmlFor={shareMenu} />
      </IconButton>
      <M3eMenu id={shareMenu}>
        <M3eMenuItem onClick={() => void shareText()}>
          <M3eIcon slot="icon" name="notes" />
          {t.asText}
        </M3eMenuItem>
        <M3eMenuItem disabled={state.status !== "ready"} onClick={() => void shareImage()}>
          <M3eIcon slot="icon" name="image" />
          {t.asImage}
        </M3eMenuItem>
      </M3eMenu>
    </>
  );

  return (
    <Screen
      pageTitle={headword}
      title={
        <button
          type="button"
          className={styles.headword}
          title={t.editInSearch}
          style={isMorphTarget ? { viewTransitionName: "headword" } : undefined}
          {...press}
          onClick={() => !wasLong() && backToSearch(headword)}
        >
          {headword}
        </button>
      }
      size="large"
      actions={actions}
    >
      <WordHeader
        word={headword}
        entry={state.status === "ready" ? state.entry : undefined}
        ipaGb={englishEntry?.ipaGb ?? (state.status === "ready" ? state.entry.ipaGb : undefined)}
        cefr={cefr}
        inExam={Boolean(examEntry)}
      />

      {state.status === "loading" && <div className={styles.placeholder} />}
      {state.status === "error" && (
        <EmptyState icon="cloud_off" title={t.wordLoadFailed} description={t.checkConnection}>
          <M3eButton variant="tonal" onClick={retry}>
            {common.retry}
          </M3eButton>
        </EmptyState>
      )}
      {state.status === "missing" && (
        <EmptyState
          icon="search_off"
          title={t.notInThisDictionary}
          description={hasFeature(mode, "turkish") ? t.noTurkish : t.noEntry}
        />
      )}
      {state.status === "ready" &&
        (state.entry.senses.length > 0 ? (
          <Definitions meanings={state.entry.senses} />
        ) : (
          <Translations groups={state.entry.groups} />
        ))}

      {state.status !== "loading" && (
        <div className={styles.extras}>
          <Yours word={headword} className={styles.box} headerClassName={styles.boxHeader} />
          <Readings word={headword} />
          {examEntry && <ExamCard entry={examEntry} className={styles.box} headerClassName={styles.boxHeader} />}
          {state.status === "ready" && <Inflections entry={state.entry} />}
          {state.status === "ready" && (
            <Phrases
              word={state.entry.word}
              within={state.entry.phrases ?? englishEntry?.phrases ?? []}
              className={styles.box}
              headerClassName={styles.boxHeader}
            />
          )}
          {state.status === "ready" && hasFeature(mode, "examples") && (
            <Examples
              word={state.entry.word}
              forms={state.entry.inflections.map((f) => f.form)}
              showTranslation={mode.known !== mode.learning}
              className={styles.box}
              headerClassName={styles.boxHeader}
            />
          )}
          {hasPanel && <EnglishDefinition state={english.state} retry={english.retry} />}
          <AiAnalysis
            word={headword}
            exam={examEntry ?? undefined}
            className={styles.box}
            headerClassName={styles.boxHeader}
          />
          <QuickLinks word={headword} />
        </div>
      )}
    </Screen>
  );
}

function WordHeader({
  word,
  entry,
  ipaGb,
  cefr,
  inExam,
}: {
  word: string;
  entry?: DictionaryEntry;
  ipaGb?: string | undefined;
  cefr?: CefrLevel | undefined;
  inExam?: boolean;
}) {
  const t = useT(SOZLUK);
  const hasAccents = hasFeature(useMode(), "accents");
  const accent = useSettings((s) => s.accent);

  const ipa = (accent === "en-GB" && ipaGb) || entry?.ipa;
  const set = useSettings((s) => s.set);
  const menu = `accent-${useId().replace(/[^\w-]/g, "")}`;
  useEffect(() => preparePronunciation(word), [word]);
  const accentLabel = accent === "en-GB" ? t.accentUk : t.accentUs;
  const playLabel = useSpeakLabel(word, accent, hasAccents ? accentLabel : t.listen);
  const pick = (next: Accent) => {
    set("accent", next);
    pronounce(word, next);
  };
  return (
    <div className={styles.wordHeader}>
      {entry?.noun && <NounForms word={entry.word} noun={entry.noun} />}
      {(ipa || cefr || inExam || (entry && isCommon(entry.zipf))) && (
        <p className={`body-large selectable ${styles.ipaLine}`}>
          {ipa && <span className="muted">/{ipa}/</span>}
          {cefr && <span className={`label-medium ${styles.cefr}`}>{cefr}</span>}
          {inExam && <span className={`label-medium ${styles.examBadge}`}>{t.examBadge}</span>}
          {entry && isCommon(entry.zipf) && <span className={`label-medium ${styles.common}`}>{t.common}</span>}
        </p>
      )}
      <div className={styles.pronunciation}>
        <M3eSplitButton variant="tonal" size="small">
          <M3eButton slot="leading-button" aria-label={playLabel} title={playLabel} onClick={() => pronounce(word)}>
            <SpeakIcon slot="icon" word={word} accent={accent} />
            {hasAccents ? accentLabel : t.listen}
          </M3eButton>

          <M3eIconButton slot="trailing-button" aria-label={t.pronunciation}>
            <M3eIcon name="keyboard_arrow_down" />
            <M3eMenuTrigger htmlFor={menu} />
          </M3eIconButton>
        </M3eSplitButton>
        <M3eMenu id={menu}>
          {hasAccents && (
            <>
              <M3eMenuItemRadio checked={accent === "en-US"} onClick={() => pick("en-US")}>
                {t.accentUs}
              </M3eMenuItemRadio>
              <M3eMenuItemRadio checked={accent === "en-GB"} onClick={() => pick("en-GB")}>
                {t.accentUk}
              </M3eMenuItemRadio>
            </>
          )}
          <M3eMenuItem onClick={() => pronounce(word, accent, { slow: true })}>
            <M3eIcon slot="icon" name="slow_motion_video" />
            {t.slow}
          </M3eMenuItem>
        </M3eMenu>
      </div>
      {entry && <FormLinks entry={entry} />}
    </div>
  );
}

function FormLinks({ entry }: { entry: DictionaryEntry }) {
  const push = usePush();
  const { inflectedFrom, lemmas, compound } = entry;
  if (!inflectedFrom && lemmas.length === 0 && !compound) return null;
  return (
    <div className={styles.facts}>
      {compound && (
        <p className={`body-medium selectable ${styles.fact}`} lang="de">
          <M3eIcon name="call_split" />
          {compound.word} = {compound.head} + {entry.word}
        </p>
      )}
      {inflectedFrom && (
        <p className={`body-medium selectable ${styles.fact}`}>
          <M3eIcon name="subdirectory_arrow_right" />
          {describeForm(inflectedFrom.form, inflectedFrom)}
        </p>
      )}
      {lemmas.map((link) => (
        <div key={`${link.lemma}-${link.code}`} className={styles.fact}>
          <M3eIcon name="subdirectory_arrow_right" />
          <p className="body-medium selectable">{describeForm(entry.word, link)}</p>
          <M3eButton variant="text" size="small" onClick={() => push(WORD_ROUTE, link.lemma)}>
            {link.lemma}
            <M3eIcon slot="trailing-icon" name="arrow_forward" />
          </M3eButton>
        </div>
      ))}
    </div>
  );
}

function Readings({ word }: { word: string }) {
  const t = useT(SOZLUK);
  const readings = useWordReadings(word);
  if (!readings?.length) return null;
  return (
    <M3eCard variant="filled" className={styles.box}>
      <h2 slot="header" className={`title-medium ${styles.boxHeader}`}>
        <M3eIcon name="menu_book" />
        {t.fromReading}
      </h2>
      <M3eList slot="content" className={styles.readings}>
        {readings.map(({ bookId, title, sentence, locator }) => (
          <M3eListAction
            key={sentence}
            disabled={!locator}
            onClick={() => locator && openBookAt({ bookId, locator, message: t.wentToWord, markWord: true })}
          >
            <span className={`body-large serif ${styles.reading}`}>{sentence}</span>
            <span slot="supporting-text">{title}</span>
            <span slot="trailing" className="label-large">
              {t.openInBook}
            </span>
          </M3eListAction>
        ))}
      </M3eList>
    </M3eCard>
  );
}

function Inflections({ entry }: { entry: DictionaryEntry }) {
  const t = useT(SOZLUK);
  const rowNames = usePosLabels();
  const learning = useMode().learning;
  const rows = groupForms(entry.inflections);
  if (rows.length === 0) return null;
  const typed = entry.inflectedFrom?.form;
  return (
    <M3eCard variant="filled" className={styles.box}>
      <h2 slot="header" className={`title-medium ${styles.boxHeader}`}>
        <M3eIcon name="match_case" />
        {t.inflections}
      </h2>
      <dl slot="content" className={styles.formTable}>
        {rows.map(([pos, list]) => (
          <div key={pos} className={styles.formRow}>
            <dt className={`label-medium ${styles.formPos}`}>{rowNames[pos] ?? t.other}</dt>
            <dd className="body-large selectable">
              {list.map(({ form, label, isHeadword }, i) => (
                <span key={form}>
                  <span className={styles.term}>
                    <span className={`serif ${form === typed ? styles.typedForm : ""}`}>
                      {isHeadword ? <TappableTerm text={form} lang={learning} /> : form}
                    </span>
                    {label && <span className={`label-small ${styles.formTag}`}>{label}</span>}
                    {i < list.length - 1 && <span className={styles.separator}> ·</span>}
                  </span>{" "}
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </M3eCard>
  );
}

type FormCell = { form: string; label: string; isHeadword: boolean };

function groupForms(forms: DictionaryEntry["inflections"]): [string, FormCell[]][] {
  const byPos = new Map<string, FormCell[]>();
  for (const { form, code, isHeadword } of forms) {
    const pos = code.split(".")[0] ?? "";
    const list = byPos.get(pos) ?? [];
    const label = shortFormLabel(code);
    const same = list.find((f) => f.form === form);
    if (same) same.label = [same.label, label].filter(Boolean).join(", ");
    else list.push({ form, label, isHeadword });
    byPos.set(pos, list);
  }
  return [...byPos];
}

const VISIBLE_GROUPS = 4;
const COLLAPSED_TERMS = 16;

function Translations({ groups }: { groups: TranslationGroup[] }) {
  const t = useT(SOZLUK);
  const canFold = groups.length > VISIBLE_GROUPS + 1;
  const shown = canFold ? groups.slice(0, VISIBLE_GROUPS) : groups;
  const rest = canFold ? groups.slice(VISIBLE_GROUPS) : [];
  return (
    <div className={styles.groups}>
      {shown.map((group, i) => (
        <div key={group.category}>
          {i > 0 && <M3eDivider />}
          <TranslationBlock group={group} isLead={i === 0} />
        </div>
      ))}
      {rest.length > 0 && (
        <>
          <M3eDivider />
          <M3eExpansionPanel className={styles.moreGroups}>
            <span slot="header" className={styles.moreHeader}>
              <span className="title-small">{t.moreFields(rest.length)}</span>
              <span className={`body-small muted ${styles.restLabels}`}>{rest.map((g) => g.label).join(" · ")}</span>
            </span>
            {rest.map((group) => (
              <div key={group.category}>
                <M3eDivider />
                <TranslationBlock group={group} isLead={false} />
              </div>
            ))}
          </M3eExpansionPanel>
        </>
      )}
    </div>
  );
}

function TranslationBlock({ group, isLead }: { group: TranslationGroup; isLead: boolean }) {
  const t = useT(SOZLUK);
  const [isExpanded, setExpanded] = useState(false);
  const isLong = group.terms.length > COLLAPSED_TERMS + 4;
  const terms = isLong && !isExpanded ? group.terms.slice(0, COLLAPSED_TERMS) : group.terms;
  return (
    <section className={styles.group}>
      <h2 className={`label-large ${styles.groupLabel}`}>
        {group.label}
        <span className={styles.count}>{group.terms.length}</span>
      </h2>

      <p className={`serif selectable ${isLead ? "title-large" : "body-large"} ${styles.terms}`}>
        {terms.map((term, i) => (
          <span key={term}>
            <span className={styles.term}>
              <TappableTerm text={term} lang="tr" />
              {i < terms.length - 1 && <span className={styles.separator}>,</span>}
            </span>{" "}
          </span>
        ))}
      </p>
      {isLong && (
        <M3eButton variant="text" size="small" onClick={() => setExpanded(!isExpanded)} className={styles.more}>
          {isExpanded ? t.showLess : t.showAll(group.terms.length)}
        </M3eButton>
      )}
    </section>
  );
}

type EnglishState = { status: "loading" | "missing" | "error" } | { status: "ready"; entry: EnglishEntry };

function useExam(word: string): ExamEntry | null {
  const [loaded, setLoaded] = useState<{ of: string; entry: ExamEntry | null } | null>(null);
  useEffect(() => {
    if (!word) return;
    let isCurrent = true;
    loadExam(word).then(
      (entry) => isCurrent && setLoaded({ of: word, entry }),
      () => isCurrent && setLoaded({ of: word, entry: null }),
    );
    return () => {
      isCurrent = false;
    };
  }, [word]);
  return word && loaded?.of === word ? loaded.entry : null;
}

function useCefr(word: string, fromExam?: CefrLevel): CefrLevel | undefined {
  const [loaded, setLoaded] = useState<{ of: string; level: CefrLevel | null } | null>(null);
  useEffect(() => {
    if (!word || fromExam) return;
    let isCurrent = true;
    loadCefr(word).then(
      (level) => isCurrent && setLoaded({ of: word, level }),
      () => isCurrent && setLoaded({ of: word, level: null }),
    );
    return () => {
      isCurrent = false;
    };
  }, [word, fromExam]);
  if (fromExam) return fromExam;
  return word && loaded?.of === word ? (loaded.level ?? undefined) : undefined;
}

function useEnglish(word: string): { state: EnglishState; retry: () => void } {
  const [loaded, setLoaded] = useState<{ of: string; state: EnglishState } | null>(null);
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    let isCurrent = true;
    const settle = (state: EnglishState) => isCurrent && setLoaded({ of: word, state });
    loadEnglish(word).then(
      (entry) => settle(entry ? { status: "ready", entry } : { status: "missing" }),
      () => settle({ status: "error" }),
    );
    return () => {
      isCurrent = false;
    };
  }, [word, attempt]);
  return {
    state: loaded?.of === word ? loaded.state : { status: "loading" },
    retry: () => setAttempt((n) => n + 1),
  };
}

function EnglishDefinition({ state, retry }: { state: EnglishState; retry: () => void }) {
  const t = useT(SOZLUK);
  const common = useT(COMMON);
  const isOpen = useSettings((s) => s.englishOpen);
  const set = useSettings((s) => s.set);
  const hasMeanings = state.status === "ready" && state.entry.meanings.length > 0;

  return (
    <M3eExpansionPanel
      className={styles.panel}
      open={isOpen}
      onOpening={() => set("englishOpen", true)}
      onClosing={() => set("englishOpen", false)}
    >
      <span slot="header" className={styles.boxHeader}>
        <M3eIcon name="menu_book" />
        <span className="title-medium">{t.englishDefinition}</span>
      </span>
      <div className={`selectable ${styles.panelBody}`}>
        {state.status === "loading" && <M3eLoadingIndicator className={styles.loader} />}
        {(state.status === "missing" || (state.status === "ready" && !hasMeanings)) && (
          <p className="body-medium muted">{t.noDefinition}</p>
        )}
        {state.status === "error" && (
          <p className="body-medium muted">
            {t.definitionFailed}{" "}
            <M3eButton variant="text" size="small" onClick={retry}>
              {common.retry}
            </M3eButton>
          </p>
        )}
        {state.status === "ready" && <Meanings meanings={state.entry.meanings} />}
      </div>
    </M3eExpansionPanel>
  );
}

function QuickLinks({ word }: { word: string }) {
  const t = useT(SOZLUK);
  const links = useQuickLinks();
  const isOnline = useIsOnline();
  const push = usePush();
  return (
    <M3eCard variant="filled" className={styles.box}>
      <h2 slot="header" className={`title-medium ${styles.boxHeader}`}>
        <M3eIcon name="link" />
        {t.links}
      </h2>
      <M3eChipSet slot="content">
        {links.map((link) => (
          <M3eAssistChip
            key={link.id}
            href={linkUrl(link, word)}
            target="_blank"
            rel="noopener noreferrer"
            disabled={!isOnline}
          >
            {link.label}
            <M3eIcon slot="icon" name="open_in_new" />
          </M3eAssistChip>
        ))}
        <M3eAssistChip onClick={() => push("ayar", "baglantilar")}>
          {t.edit}
          <M3eIcon slot="icon" name="edit" />
        </M3eAssistChip>
      </M3eChipSet>
    </M3eCard>
  );
}
