export interface FuzzyIndex {
  byLength: Map<number, { word: string; zipf: number }[]>;
}

export function parseFuzzyIndex(text: string): FuzzyIndex {
  const byLength = new Map<number, { word: string; zipf: number }[]>();
  for (const line of text.split("\n")) {
    const space = line.indexOf(" ");
    if (space < 1) continue;
    const word = line.slice(0, space);
    const bucket = byLength.get(word.length) ?? [];
    bucket.push({ word, zipf: Number(line.slice(space + 1)) / 10 });
    byLength.set(word.length, bucket);
  }
  return { byLength };
}

export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prevPrev: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min((prev[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, (prevPrev[j - 2] ?? 0) + 1);
      }
      row[j] = value;
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > max) return max + 1;
    prevPrev = prev;
    prev = row;
  }
  return prev[b.length] ?? max + 1;
}

export function closestWords(index: FuzzyIndex, query: string, limit = 5): string[] {
  const q = query.trim().toLowerCase();
  if (!/^[a-z]{2,}$/.test(q)) return [];
  const max = q.length <= 4 ? 1 : 2;
  const found: { word: string; zipf: number; distance: number }[] = [];
  for (let length = q.length - max; length <= q.length + max; length++) {
    for (const candidate of index.byLength.get(length) ?? []) {
      if (candidate.word === q) continue;
      const distance = editDistance(q, candidate.word, max);
      if (distance <= max) found.push({ ...candidate, distance });
    }
  }
  found.sort((a, b) => a.distance - b.distance || b.zipf - a.zipf);
  return found.slice(0, limit).map((f) => f.word);
}
