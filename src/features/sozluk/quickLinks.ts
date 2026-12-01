import { tOf } from "../../lib/i18n";
import { type Mode, useMode } from "../../lib/modes";
import { type ModeId, useSettings } from "../../lib/settings";
import { SOZLUK } from "./strings";

export interface QuickLink {
  id: string;
  label: string;
  template: string;
}

const ENGLISH_LINKS: QuickLink[] = [
  { id: "youglish", label: "YouGlish", template: "https://youglish.com/pronounce/{q}/english" },
  {
    id: "cambridge",
    label: "Cambridge",
    template: "https://dictionary.cambridge.org/search/direct/?datasetsearch=english&q={q}",
  },
  {
    id: "oxford",
    label: "Oxford Learner's",
    template: "https://www.oxfordlearnersdictionaries.com/search/english/?q={q}",
  },
  { id: "etymonline", label: "Etymonline", template: "https://www.etymonline.com/search?q={q}" },
  { id: "merriam", label: "Merriam-Webster", template: "https://www.merriam-webster.com/dictionary/{q}" },
  { id: "google", label: "Google", template: "https://www.google.com/search?q=define%20{q}" },
  { id: "images", label: "Images", template: "https://www.google.com/search?tbm=isch&q={q}" },
];

const ENGLISH_SUGGESTED: QuickLink[] = [
  { id: "longman", label: "Longman", template: "https://www.ldoceonline.com/search/english/direct/?q={q}" },
  { id: "collins", label: "Collins", template: "https://www.collinsdictionary.com/search/?dictCode=english&q={q}" },
  { id: "vocabulary", label: "Vocabulary.com", template: "https://www.vocabulary.com/dictionary/{q}" },
  { id: "wiktionary", label: "Wiktionary", template: "https://en.wiktionary.org/wiki/Special:Search?search={q}" },
  { id: "thesaurus", label: "Thesaurus.com", template: "https://www.thesaurus.com/browse/{q}" },
  { id: "ludwig", label: "Ludwig", template: "https://ludwig.guru/s/{q}" },
  { id: "wikipedia", label: "Wikipedia", template: "https://en.wikipedia.org/w/index.php?search={q}" },
];

const BUILT_IN: Readonly<Record<ModeId, QuickLink[]>> = {
  "tr-en": [
    ...ENGLISH_LINKS,
    { id: "tureng", label: "Tureng", template: "https://tureng.com/tr/turkce-ingilizce/{q}" },
  ],
  "en-en": [
    ...ENGLISH_LINKS,
    { id: "collins", label: "Collins", template: "https://www.collinsdictionary.com/search/?dictCode=english&q={q}" },
  ],
  "en-de": [
    { id: "dwds", label: "DWDS", template: "https://www.dwds.de/wb/{q}" },
    { id: "duden", label: "Duden", template: "https://www.duden.de/suchen/dudenonline/{q}" },
    { id: "dictcc", label: "dict.cc", template: "https://www.dict.cc/?s={q}" },
    { id: "leo", label: "LEO", template: "https://dict.leo.org/german-english/{q}" },
    { id: "linguee", label: "Linguee", template: "https://www.linguee.com/german-english/search?query={q}" },
    { id: "youglish-de", label: "YouGlish", template: "https://youglish.com/pronounce/{q}/german" },
    { id: "images", label: "Images", template: "https://www.google.com/search?tbm=isch&q={q}" },
  ],
};

const SUGGESTED: Readonly<Record<ModeId, QuickLink[]>> = {
  "tr-en": [
    ...ENGLISH_SUGGESTED,
    {
      id: "collins",
      label: "Collins",
      template: "https://www.collinsdictionary.com/search/?dictCode=english&q={q}",
    },
    {
      id: "reverso",
      label: "Reverso Context",
      template: "https://context.reverso.net/translation/english-turkish/{q}",
    },
    {
      id: "gtranslate",
      label: "Google Translate",
      template: "https://translate.google.com/?sl=en&tl=tr&text={q}&op=translate",
    },
    { id: "deepl", label: "DeepL", template: "https://www.deepl.com/translator#en/tr/{q}" },
    { id: "seslisozluk", label: "Sesli Sözlük", template: "https://www.seslisozluk.net/{q}-nedir-ne-demek/" },
    { id: "zargan", label: "Zargan", template: "https://www.zargan.com/tr/q/{q}-ceviri-nedir" },
  ].filter((l, i, all) => all.findIndex((m) => m.id === l.id) === i),
  "en-en": ENGLISH_SUGGESTED.filter((l) => l.id !== "collins"),
  "en-de": [
    { id: "wiktionary-de", label: "Wiktionary", template: "https://en.wiktionary.org/wiki/{q}#German" },
    {
      id: "reverso-de",
      label: "Reverso Context",
      template: "https://context.reverso.net/translation/german-english/{q}",
    },
    { id: "pons", label: "PONS", template: "https://en.pons.com/translate/german-english/{q}" },
    { id: "verbformen", label: "Verbformen", template: "https://www.verbformen.com/?w={q}" },
    { id: "forvo", label: "Forvo", template: "https://forvo.com/word/{q}/#de" },
    {
      id: "deepl-de",
      label: "DeepL",
      template: "https://www.deepl.com/translator#de/en/{q}",
    },
  ],
};

const named = (link: QuickLink): QuickLink => (link.id === "images" ? { ...link, label: tOf(SOZLUK).images } : link);

export const builtInLinks = (mode: Mode): readonly QuickLink[] => BUILT_IN[mode.id].map(named);
export const suggestedLinks = (mode: Mode): readonly QuickLink[] => SUGGESTED[mode.id];

export const linkUrl = (link: QuickLink, word: string) => link.template.replaceAll("{q}", encodeURIComponent(word));

export const isBuiltIn = (mode: Mode, id: string) => BUILT_IN[mode.id].some((l) => l.id === id);

export function useAllLinks(): (QuickLink & { isOn: boolean })[] {
  const mode = useMode();
  const saved = useSettings((s) => s.linkOrder);
  const order = saved.length > 0 ? saved : BUILT_IN[mode.id].map((l) => l.id);
  const hidden = useSettings((s) => s.linkHidden);
  const custom = useSettings((s) => s.customLinks);
  useSettings((s) => s.uiLanguage);
  const known = new Map([...BUILT_IN[mode.id], ...SUGGESTED[mode.id], ...custom].map((l) => [l.id, named(l)]));
  return order.flatMap((id) => {
    const link = known.get(id);
    return link ? [{ ...link, isOn: !hidden.includes(id) }] : [];
  });
}

export const useQuickLinks = () => useAllLinks().filter((l) => l.isOn);

export type TemplateResult = { ok: true; template: string } | { ok: false; message: string };

export function toTemplate(address: string): TemplateResult {
  const text = address.trim();
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, message: tOf(SOZLUK).badAddress };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, message: tOf(SOZLUK).badProtocol };
  }
  if (text.includes("{q}")) return { ok: true, template: text };
  if (!/example/i.test(text)) {
    return { ok: false, message: tOf(SOZLUK).noExample };
  }
  return { ok: true, template: text.replace(/example/gi, "{q}") };
}
