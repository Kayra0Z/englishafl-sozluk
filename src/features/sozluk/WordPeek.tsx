import { M3eBottomSheet } from "@m3e/react/bottom-sheet";
import { M3eButton } from "@m3e/react/button";
import { M3eCard } from "@m3e/react/card";
import { M3eAssistChip, M3eChipSet } from "@m3e/react/chips";
import { M3eIcon } from "@m3e/react/icon";
import type { M3eBottomSheetElement } from "@m3e/web/bottom-sheet";
import type { M3eCardElement } from "@m3e/web/card";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { isWordRoute, nav, useCloseOnBack, useNav, WORD_ROUTE } from "../../app/nav";
import { recordBookLookup, setContextMeaning, type WordContext, writeErrorMessage } from "../../lib/db";
import { useT } from "../../lib/i18n";
import { LANGUAGE_NAMES } from "../../lib/languages";
import { hasFeature, useMode } from "../../lib/modes";
import { notify, useHasMouse } from "../../lib/platform";
import { useSettings } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import { type PeekAnchor, peek, usePeek } from "../../ui/peek";
import { COMMON } from "../../ui/strings";
import { type DictionaryEntry, type KnownEntry, lookup, withArticle } from "./dictionary";
import { loadEnglish } from "./english";
import { InSentence } from "./InSentence";
import { describeForm } from "./lemma";
import { PeekTranslation } from "./PeekTranslation";
import { SpeakIcon, useSpeakLabel } from "./Pronounce";
import { SaveButton } from "./saved";
import { preparePronunciation, pronounce } from "./speech";
import { SOZLUK } from "./strings";
import { type LookupState, useEntry, useKnownEntry } from "./useEntry";
import styles from "./WordPeek.module.css";
import { LookupHint } from "./Yours";

export function WordPeek() {
  const word = usePeek((s) => s.word);
  const isOpen = usePeek((s) => s.isOpen);
  const opener = usePeek((s) => s.opener);
  const hasMouse = useHasMouse();

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      peek.close();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [isOpen]);

  useCloseOnBack(isOpen, peek.close);

  useEffect(() => {
    if (!isOpen || !opener) return;
    opener.setAttribute("aria-expanded", "true");
    return () => opener.setAttribute("aria-expanded", "false");
  }, [isOpen, opener]);

  return hasMouse ? <PeekCard word={word} isOpen={isOpen} /> : <PeekSheet word={word} isOpen={isOpen} />;
}

function usePeekContent(word: string) {
  const lang = usePeek((s) => s.lang);
  const kind = usePeek((s) => s.kind);
  const context = usePeek((s) => s.context);
  const sentence = context?.sentence && /\s/.test(context.sentence) ? context.sentence : undefined;
  const isWord = kind === "word";
  const isLearned = lang === useMode().learning;
  const english = useEntry(isWord && isLearned ? word : "");
  const turkish = useKnownEntry(isWord && !isLearned ? word : "");
  const headword = !isWord
    ? word
    : !isLearned
      ? turkish.state.status === "ready"
        ? turkish.state.entry.term
        : word
      : english.state.status === "ready"
        ? english.state.entry.word
        : word;

  const isOnScreen = useNav((s) => {
    const top = s.stacks[s.tab].at(-1);
    return isWordRoute(top?.route) && top.params[0]?.toLowerCase() === headword.toLowerCase();
  });
  const phrase = usePhrase(isWord && isLearned ? context?.phrases : undefined);
  const found = english.state.status === "ready" ? english.state.entry.word : undefined;
  useEffect(() => {
    if (context && found) recordBookLookup(found, context).catch((error) => notify(writeErrorMessage(error)));
  }, [context, found]);
  return {
    kind,
    lang,
    english,
    turkish,
    headword,
    context,
    sentence,
    phrase: phrase?.toLowerCase() === headword.toLowerCase() ? undefined : phrase,
    canOpen: isWord && isLearned && !isOnScreen,
    isLearned,
  };
}

function usePhrase(candidates: string[] | undefined): string | undefined {
  const [found, setFound] = useState<{ candidates: string[]; phrase: string }>();
  useEffect(() => {
    if (!candidates?.length) return;
    let isCurrent = true;

    Promise.all(candidates.map((c) => lookup(c).catch(() => null))).then((entries) => {
      const entry = entries.find((e) => e?.word.includes(" "));
      if (isCurrent) setFound(entry ? { candidates, phrase: entry.word } : undefined);
    });
    return () => {
      isCurrent = false;
    };
  }, [candidates]);
  return found && found.candidates === candidates ? found.phrase : undefined;
}

function PeekContent({ content, slot }: { content: ReturnType<typeof usePeekContent>; slot?: string }) {
  const { kind, lang, english, turkish, headword, context, phrase, isLearned } = content;
  const [sense, setSense] = useState<{ of: string; meaning: string } | null>(null);
  const accent = useSettings((s) => s.accent);
  const mode = useMode();
  const [gbIpa, setGbIpa] = useState<{ of: string; ipa?: string } | null>(null);
  const needPanelGb =
    kind === "word" &&
    isLearned &&
    accent === "en-GB" &&
    hasFeature(mode, "englishPanel") &&
    english.state.status === "ready" &&
    !english.state.entry.ipaGb;

  useEffect(() => {
    if (!needPanelGb) return;
    let isCurrent = true;
    loadEnglish(headword)
      .then((e) => isCurrent && setGbIpa({ of: headword, ipa: e?.ipaGb }))
      .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, [needPanelGb, headword]);

  if (kind === "text") return <PeekTranslation text={headword} lang={lang} slot={slot} />;
  const panelGb = gbIpa?.of === headword ? gbIpa.ipa : undefined;
  const ipa =
    isLearned && english.state.status === "ready"
      ? (accent === "en-GB" && (english.state.entry.ipaGb ?? panelGb)) || english.state.entry.ipa
      : undefined;

  const sentence = isLearned ? content.sentence : undefined;
  const senseOf = `${headword}\n${sentence ?? ""}`;
  const meaning = sense?.of === senseOf ? sense.meaning : undefined;
  const saveContext = context?.sentence
    ? { sentence: context.sentence, bookId: context.bookId, locator: context.locator, ...(meaning && { meaning }) }
    : undefined;
  const keepSense = (found: string) => {
    setSense({ of: senseOf, meaning: found });
    if (sentence) void setContextMeaning(headword, sentence, found).catch(() => undefined);
  };
  return (
    <>
      <PeekHeader headword={headword} ipa={ipa} isEnglish={isLearned} slot={slot} context={saveContext} />
      {isLearned && <LookupHint word={headword} />}
      {sentence && english.state.status === "ready" && (
        <InSentence word={headword} sentence={sentence} onSense={keepSense} />
      )}
      {isLearned ? (
        <PeekTerms
          state={english.state}
          phrase={phrase}
          retry={english.retry}
          onTranslate={() => peek.translate(headword)}
        />
      ) : (
        <TurkishTerms state={turkish.state} retry={turkish.retry} onTranslate={() => peek.translate(headword)} />
      )}
    </>
  );
}

const CARD_WIDTH = 352;
const CARD_GAP = 8;
const CARD_MARGIN = 16;
const CARD_MIN_ROOM = 240;

function placeCard(anchor: PeekAnchor | undefined): { style: CSSProperties; isAbove: boolean } {
  const { innerWidth, innerHeight } = window;
  const width = Math.min(CARD_WIDTH, innerWidth - 2 * CARD_MARGIN);
  const place = (x: number, y: number, originX: number, maxHeight: number) => ({
    width,
    maxHeight,
    "--peek-x": `${x}px`,
    "--peek-y": `${y}px`,
    "--peek-origin-x": `${originX}px`,
  });
  if (!anchor) {
    const x = innerWidth - width - CARD_MARGIN;
    return { style: place(x, innerHeight - CARD_MARGIN, width / 2, innerHeight - 2 * CARD_MARGIN), isAbove: true };
  }
  const centre = (anchor.left + anchor.right) / 2;
  const x = Math.min(Math.max(centre - width / 2, CARD_MARGIN), innerWidth - width - CARD_MARGIN);
  const originX = Math.min(Math.max(centre - x, 0), width);
  const roomBelow = innerHeight - anchor.bottom - CARD_GAP - CARD_MARGIN;
  const roomAbove = anchor.top - CARD_GAP - CARD_MARGIN;
  const isAbove = roomBelow < CARD_MIN_ROOM && roomBelow < roomAbove;
  return isAbove
    ? { style: place(x, anchor.top - CARD_GAP, originX, roomAbove), isAbove }
    : { style: place(x, anchor.bottom + CARD_GAP, originX, roomBelow), isAbove };
}

function PeekCard({ word, isOpen }: { word: string; isOpen: boolean }) {
  const t = useT(SOZLUK);
  const anchor = usePeek((s) => s.anchor);
  const card = useRef<M3eCardElement>(null);
  const content = usePeekContent(word);
  const { headword } = content;
  const { style, isAbove } = placeCard(anchor);

  useEffect(() => {
    if (!isOpen) return;
    const dismiss = (e: Event) => {
      const target = e.target as Node | null;
      if (target && card.current?.contains(target)) return;
      if (e.type === "pointerdown" && target instanceof Element && target.closest("[data-tappable]")) return;
      peek.close();
    };
    addEventListener("pointerdown", dismiss, true);
    addEventListener("scroll", dismiss, { capture: true, passive: true });
    addEventListener("resize", dismiss);
    return () => {
      removeEventListener("pointerdown", dismiss, true);
      removeEventListener("scroll", dismiss, true);
      removeEventListener("resize", dismiss);
    };
  }, [isOpen]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    const { viaKeyboard, opener } = usePeek.getState();
    if (!isOpen || !viaKeyboard) return;
    card.current?.focus({ preventScroll: true });
    return () => opener?.focus({ preventScroll: true });
  }, [isOpen, word]);

  return (
    <M3eCard
      ref={card}
      variant="elevated"
      role="dialog"
      aria-label={content.kind === "text" ? t.translation : t.preview(headword)}
      tabIndex={-1}
      className={styles.card}
      data-open={isOpen ? "" : undefined}
      data-above={isAbove ? "" : undefined}
      style={style}
    >
      <div slot="content" className={styles.body}>
        <PeekContent content={content} />
        <div className={styles.cardActions} hidden={!content.canOpen && !content.sentence}>
          {content.sentence && <TranslateSentence sentence={content.sentence} variant="text" />}
          {content.canOpen && (
            <M3eButton
              variant="text"
              onClick={() => {
                peek.close();
                nav.push(WORD_ROUTE, headword);
              }}
            >
              {t.open}
              <M3eIcon slot="trailing-icon" name="arrow_forward" />
            </M3eButton>
          )}
        </div>
      </div>
    </M3eCard>
  );
}

const FULL_DETENT = 1;

async function settled(element: HTMLElement) {
  await new Promise<number>(requestAnimationFrame);
  await Promise.allSettled(element.getAnimations().map((animation) => animation.finished));
  await new Promise<number>(requestAnimationFrame);
}

function isFull(element: HTMLElement) {
  try {
    return element.matches(":state(--full)");
  } catch {
    return false;
  }
}

function PeekSheet({ word, isOpen }: { word: string; isOpen: boolean }) {
  const t = useT(SOZLUK);
  const sheet = useRef<M3eBottomSheetElement>(null);
  const content = usePeekContent(word);
  const { headword, canOpen, sentence } = content;

  const openPage = () => {
    const element = sheet.current;
    if (!element || !canOpen || "handoff" in element.dataset) return;
    element.dataset.handoff = "";
    peek.close();
    nav.push(WORD_ROUTE, headword);
  };

  const growIntoPage = async () => {
    const element = sheet.current;
    if (!element) return;
    element.show(FULL_DETENT);
    await settled(element);
    openPage();
  };

  const onRelease = async () => {
    const element = sheet.current;
    if (!element) return;
    await settled(element);
    if (element.open && isFull(element)) openPage();
  };

  return (
    <M3eBottomSheet
      ref={sheet}
      modal
      hideable
      handle
      handleLabel={canOpen ? t.sheetHandle : t.sheetHandleClose}
      detents={canOpen ? ["fit", "full"] : ["fit"]}
      open={isOpen}
      className={styles.sheet}
      onPointerUp={() => void onRelease()}
      onKeyUp={() => void onRelease()}
      onClosed={() => {
        if (sheet.current) delete sheet.current.dataset.handoff;
        peek.close();
      }}
    >
      <PeekContent content={content} slot="header" />
      {(canOpen || sentence) && (
        <div className={styles.sheetActions}>
          {sentence && <TranslateSentence sentence={sentence} variant="outlined" />}
          {canOpen && (
            <M3eButton variant="tonal" onClick={() => void growIntoPage()}>
              {t.open}
              <M3eIcon slot="trailing-icon" name="arrow_forward" />
            </M3eButton>
          )}
        </div>
      )}
    </M3eBottomSheet>
  );
}

function TranslateSentence({ sentence, variant }: { sentence: string; variant: "text" | "outlined" }) {
  const t = useT(SOZLUK);
  return (
    <M3eButton variant={variant} onClick={() => peek.translate(sentence)}>
      <M3eIcon slot="icon" name="translate" />
      {t.translateSentence}
    </M3eButton>
  );
}

function PeekHeader({
  headword,
  ipa,
  isEnglish,
  slot,
  context,
}: {
  headword: string;
  ipa?: string;
  isEnglish: boolean;
  slot?: string;
  context?: WordContext;
}) {
  useEffect(() => {
    if (isEnglish) preparePronunciation(headword);
  }, [isEnglish, headword]);
  const accent = useSettings((s) => s.accent);
  const speakLabel = useSpeakLabel(headword, accent);
  return (
    <header slot={slot} className={styles.header}>
      <div className={`selectable ${styles.title}`}>
        <h2 className={`headline-small serif ${styles.word}`}>{headword}</h2>
        {ipa && <p className={`body-medium muted ${styles.ipa}`}>/{ipa}/</p>}
      </div>
      {isEnglish && (
        <>
          <IconButton label={speakLabel} onClick={() => pronounce(headword)}>
            <SpeakIcon word={headword} accent={accent} />
          </IconButton>
          <SaveButton word={headword} context={context} />
        </>
      )}
    </header>
  );
}

function LookupError({ retry }: { retry: () => void }) {
  const t = useT(SOZLUK);
  const common = useT(COMMON);
  return (
    <div className={styles.reveal}>
      <p className="body-medium muted">{t.lookupFailed}</p>
      <M3eButton variant="text" size="small" className={styles.retry} onClick={retry}>
        {common.retry}
      </M3eButton>
    </div>
  );
}

function Missing({ onTranslate }: { onTranslate: () => void }) {
  const t = useT(SOZLUK);
  return (
    <div className={styles.reveal}>
      <p className="body-large muted">{t.notInDictionaryShort}</p>
      <M3eButton variant="text" size="small" className={styles.retry} onClick={onTranslate}>
        <M3eIcon slot="icon" name="translate" />
        {t.translate}
      </M3eButton>
    </div>
  );
}

function PeekTerms({
  state,
  phrase,
  retry,
  onTranslate,
}: {
  state: LookupState<DictionaryEntry>;

  phrase?: string;
  retry: () => void;
  onTranslate: () => void;
}) {
  const t = useT(SOZLUK);
  return (
    <div className={`selectable ${styles.terms}`}>
      {state.status === "ready" && (
        <div className={styles.reveal}>
          {state.entry.inflectedFrom && (
            <p className="body-medium muted">
              {describeForm(state.entry.inflectedFrom.form, state.entry.inflectedFrom)}
            </p>
          )}
          {state.entry.compound && (
            <p className="body-medium muted" lang="de">
              {state.entry.compound.word} = {state.entry.compound.head} + {state.entry.word}
            </p>
          )}
          {state.entry.noun && (
            <p className="body-medium muted" lang="de">
              {withArticle(state.entry.word, state.entry.noun)}
              {state.entry.noun.plural && ` · die ${state.entry.noun.plural}`}
            </p>
          )}
          <p className={`title-large serif ${styles.lead}`}>{state.entry.summary[0]}</p>
          {state.entry.summary.length > 1 && (
            <p className={`body-large serif muted ${styles.rest}`}>{state.entry.summary.slice(1).join(", ")}</p>
          )}
          {phrase && (
            <M3eChipSet className={styles.chips}>
              <M3eAssistChip onClick={() => peek.phrase(phrase)}>
                {t.pattern}:&nbsp;<span className="serif">{phrase}</span>
              </M3eAssistChip>
            </M3eChipSet>
          )}
        </div>
      )}
      {state.status === "missing" && <Missing onTranslate={onTranslate} />}
      {state.status === "error" && <LookupError retry={retry} />}
    </div>
  );
}

function TurkishTerms({
  state,
  retry,
  onTranslate,
}: {
  state: LookupState<KnownEntry>;
  retry: () => void;
  onTranslate: () => void;
}) {
  const t = useT(SOZLUK);
  const names = useT(LANGUAGE_NAMES);
  const learning = useMode().learning;
  return (
    <div className={`selectable ${styles.terms}`}>
      {state.status === "ready" && (
        <div className={styles.reveal}>
          <p className="label-medium muted">{t.wordsFor(names[learning])}</p>
          <M3eChipSet className={styles.chips}>
            {state.entry.words.slice(0, 10).map(({ word }) => (
              <M3eAssistChip key={word} onClick={() => peek.replace(word)}>
                <span className="serif">{word}</span>
              </M3eAssistChip>
            ))}
          </M3eChipSet>
        </div>
      )}
      {state.status === "missing" && <Missing onTranslate={onTranslate} />}
      {state.status === "error" && <LookupError retry={retry} />}
    </div>
  );
}
