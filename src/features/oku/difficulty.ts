import type { FuzzyIndex } from "../sozluk/fuzzy";
import { ruleCandidates } from "../sozluk/lemma";

export interface Difficulty {
  rare: number;

  words: [word: string, count: number][];
}

const COMMON_WORDS = 10_000;
const MAX_WORDS = 30;
const MIN_REPEATS = 3;

const MIN_KNOWN = 0.75;

export interface Frequencies {
  zipf: Map<string, number>;

  threshold: number;
}

export function frequenciesFrom(index: FuzzyIndex): Frequencies {
  const zipf = new Map<string, number>();
  for (const bucket of index.byLength.values()) for (const { word, zipf: z } of bucket) zipf.set(word, z);
  const sorted = [...zipf.values()].sort((a, b) => b - a);
  return { zipf, threshold: sorted[Math.min(COMMON_WORDS, sorted.length) - 1] ?? 0 };
}

export class WordCounter {
  private readonly counts = new Map<string, number>();
  private readonly lower = new Set<string>();

  add(text: string) {
    for (const [token] of text.matchAll(/\p{L}+(?:['’]\p{L}+)*/gu)) {
      const word = token.toLowerCase().replace(/’/g, "'");
      this.counts.set(word, (this.counts.get(word) ?? 0) + 1);
      if (token === word) this.lower.add(word);
    }
  }

  measure({ zipf, threshold }: Frequencies): Difficulty | undefined {
    let known = 0;
    let all = 0;
    let rare = 0;
    const rareWords = new Map<string, number>();
    for (const [word, count] of this.counts) {
      if (!this.lower.has(word)) continue;
      all += count;

      let headword = zipf.has(word) ? word : undefined;
      for (const { lemma } of ruleCandidates(word)) {
        if ((zipf.get(lemma) ?? -1) > (headword === undefined ? -1 : (zipf.get(headword) ?? -1))) headword = lemma;
      }
      if (headword === undefined) continue;
      known += count;
      if ((zipf.get(headword) ?? 0) >= threshold) continue;
      rare += count;
      rareWords.set(headword, (rareWords.get(headword) ?? 0) + count);
    }
    if (all === 0 || known / all < MIN_KNOWN) return undefined;
    const words = [...rareWords]
      .filter(([, count]) => count >= MIN_REPEATS)
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .slice(0, MAX_WORDS);
    return { rare: rare / known, words };
  }
}
