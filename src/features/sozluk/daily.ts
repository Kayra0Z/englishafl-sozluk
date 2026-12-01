export const RESURFACE_FROM = 2;

export const RESURFACE_EVERY = 14;

export interface LookedUp {
  word: string;
  lookups: number;
}

export const dayOf = (date: Date) =>
  Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);

export function pickResurfaced(
  candidates: readonly LookedUp[],
  shown: Readonly<Record<string, number>>,
  today: number,
): string | null {
  const eligible = candidates.filter((c) => c.lookups >= RESURFACE_FROM);
  const kept = eligible.find((c) => shown[c.word] === today);
  if (kept) return kept.word;
  const fresh = eligible
    .filter((c) => {
      const day = shown[c.word];
      return day === undefined || today - day >= RESURFACE_EVERY;
    })
    .sort((a, b) => b.lookups - a.lookups || a.word.localeCompare(b.word));
  return fresh[0]?.word ?? null;
}

export function recordShown(
  shown: Readonly<Record<string, number>>,
  word: string,
  today: number,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [w, day] of Object.entries(shown)) if (today - day < RESURFACE_EVERY) out[w] = day;
  out[word] = today;
  return out;
}
