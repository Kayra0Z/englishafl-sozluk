export const ROUND = 10;

export function pickWords(words: readonly string[], count: number, random: () => number = Math.random): string[] {
  const pool = [...new Set(words)];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = pool[i];
    const b = pool[j];
    if (a !== undefined && b !== undefined) {
      pool[i] = b;
      pool[j] = a;
    }
  }
  return pool.slice(0, count);
}

export const normalize = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[‐‑–—]/g, "-")
    .replace(/\s+/g, " ");

const UMLAUTS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };

const transliterate = (text: string) => normalize(text).replace(/[äöüß]/g, (c) => UMLAUTS[c] ?? c);

export const isCorrect = (typed: string, word: string) => transliterate(typed) === transliterate(word);

export interface DiffPart {
  text: string;

  isWrong: boolean;
}

export function diff(text: string, other: string): DiffPart[] {
  const a = normalize(text);
  const b = normalize(other);

  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const row = lcs[i];
      const next = lcs[i + 1];
      if (!row || !next) continue;
      row[j] = a[i] === b[j] ? (next[j + 1] ?? 0) + 1 : Math.max(next[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  const parts: DiffPart[] = [];
  const push = (char: string, isWrong: boolean) => {
    const last = parts.at(-1);
    if (last && last.isWrong === isWrong) last.text += char;
    else parts.push({ text: char, isWrong });
  };
  let i = 0;
  let j = 0;
  while (i < a.length) {
    const char = a[i] ?? "";
    if (j < b.length && char === b[j]) {
      push(char, false);
      i++;
      j++;
    } else if (j < b.length && (lcs[i]?.[j + 1] ?? 0) > (lcs[i + 1]?.[j] ?? 0)) {
      j++;
    } else {
      push(char, true);
      i++;
    }
  }
  return parts;
}

export interface Answer {
  word: string;
  typed: string;
}

export const mistakes = (answers: readonly Answer[]) => answers.filter((a) => !isCorrect(a.typed, a.word));
