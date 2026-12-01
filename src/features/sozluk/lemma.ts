import { defineStrings, tOf, useT } from "../../lib/i18n";
import { activeMode } from "../../lib/modes";

export type FormCode = string;

export interface LemmaLink {
  lemma: string;
  code: FormCode;
}

const VOWEL = /[aeiouy]/;

export function ruleCandidates(word: string): LemmaLink[] {
  const w = word
    .trim()
    .toLowerCase()
    .replace(/^[^a-z]+|[^a-z']+$/g, "");
  const out: LemmaLink[] = [];
  const add = (lemma: string, code: FormCode) => {
    if (lemma.length >= 2 && lemma !== w && VOWEL.test(lemma) && !out.some((c) => c.lemma === lemma)) {
      out.push({ lemma, code });
    }
  };
  const stem = (suffix: string) => w.slice(0, -suffix.length);
  const undouble = (s: string) => (/([bdfgklmnprtvz])\1$/.test(s) ? s.slice(0, -1) : undefined);

  if (/['’]s$/.test(w)) add(w.slice(0, -2), "pos");
  if (/s'$/.test(w)) add(w.slice(0, -1), "pos");

  if (w.endsWith("ies")) add(`${stem("ies")}y`, "s");
  if (/(s|x|z|ch|sh|o)es$/.test(w)) add(stem("es"), "s");
  if (w.endsWith("s") && !w.endsWith("ss")) add(stem("s"), "s");

  if (w.endsWith("ied")) add(`${stem("ied")}y`, "ed");
  if (w.endsWith("ed")) {
    const s = stem("ed");
    const single = undouble(s);
    if (single) add(single, "ed");
    add(s, "ed");
    add(`${s}e`, "ed");
  }

  if (w.endsWith("ing")) {
    const s = stem("ing");
    const single = undouble(s);
    if (single) add(single, "v.ing");
    add(s, "v.ing");
    add(`${s}e`, "v.ing");
    if (s.endsWith("y")) add(`${s.slice(0, -1)}ie`, "v.ing");
  }

  for (const [suffix, code] of [
    ["est", "a.est"],
    ["er", "a.er"],
  ] as const) {
    if (!w.endsWith(suffix)) continue;
    const s = stem(suffix);
    if (s.endsWith("i")) add(`${s.slice(0, -1)}y`, code);
    const single = undouble(s);
    if (single) add(single, code);
    add(s, code);
    add(`${s}e`, code);
  }
  return out;
}

const FORMS = defineStrings({
  tr: {
    genitive: { v: "fiilinin", n: "isminin", a: "sıfatının" } as Record<string, string>,
    anyGenitive: "kelimesinin",
    labels: {
      "v.s": "üçüncü tekil şahıs hâli",
      "v.past": "geçmiş zaman hâli",
      "v.pp": "üçüncü hâli (V3)",
      "v.pastpp": "geçmiş zaman ve üçüncü hâli",
      "v.ing": "-ing hâli",
      "v.pres": "şimdiki zaman hâli",
      "n.pl": "çoğulu",
      "n.gen": "ilgi hâli",
      "a.er": "karşılaştırma derecesi",
      "a.est": "en üstünlük derecesi",
      s: "-s hâli",
      ed: "-ed hâli",
      pos: "iyelik hâli",
    } as Record<string, string>,
    aForm: "bir çekimi",
    describe: (form: string, lemma: string, genitive: string, label: string) =>
      `${form}, ${lemma} ${genitive} ${label}`,
    short: {
      "v.s": "-s",
      "v.past": "geçmiş",
      "v.pp": "V3",
      "v.pastpp": "geçmiş, V3",
      "v.ing": "-ing",
      "v.pres": "şimdiki",
      "n.pl": "çoğul",
      "n.gen": "ilgi hâli",
      "a.er": "-er",
      "a.est": "-est",
    } as Record<string, string>,
    pos: { v: "Fiil", n: "İsim", a: "Sıfat" } as Record<string, string>,
  },
  en: {
    genitive: { v: "verb", n: "noun", a: "adjective" },
    anyGenitive: "word",
    labels: {
      "v.s": "third person singular",
      "v.past": "past tense",
      "v.pp": "past participle",
      "v.pastpp": "past tense and past participle",
      "v.ing": "-ing form",
      "v.pres": "present tense",
      "n.pl": "plural",
      "n.gen": "genitive",
      "a.er": "comparative",
      "a.est": "superlative",
      s: "-s form",
      ed: "-ed form",
      pos: "possessive",
    },
    aForm: "a form",
    describe: (form: string, lemma: string, genitive: string, label: string) =>
      `${form}: ${label} of the ${genitive} ${lemma}`,
    short: {
      "v.s": "-s",
      "v.past": "past",
      "v.pp": "past participle",
      "v.pastpp": "past, past participle",
      "v.ing": "-ing",
      "v.pres": "present",
      "n.pl": "plural",
      "n.gen": "genitive",
      "a.er": "-er",
      "a.est": "-est",
    },
    pos: { v: "Verb", n: "Noun", a: "Adjective" },
  },
});

const GERMAN_SHORT: Record<string, string> = {
  "v.s": "er/sie/es",
  "v.past": "Präteritum",
  "v.pp": "Partizip II",
  "v.ing": "Partizip I",
  "n.pl": "Plural",
  "n.gen": "Genitiv",
  "a.er": "Komparativ",
  "a.est": "Superlativ",
};

const isGerman = () => activeMode().learning === "de";

export function describeForm(form: string, { lemma, code }: LemmaLink): string {
  const t = tOf(FORMS);
  const pos = code.split(".")[0] ?? "";
  const label = (isGerman() && GERMAN_SHORT[code]) || t.labels[code] || t.aForm;
  return t.describe(form, lemma, t.genitive[pos] ?? t.anyGenitive, label);
}

export const shortFormLabel = (code: string): string =>
  (isGerman() ? GERMAN_SHORT[code] : undefined) ?? tOf(FORMS).short[code] ?? "";

export const posLabels = () => tOf(FORMS).pos;
export const usePosLabels = () => useT(FORMS).pos;
