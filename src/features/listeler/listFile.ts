export interface PastedWord {
  word: string;
  note?: string;
}

export const MAX_PASTED = 2000;
const MAX_WORD = 80;

export function parseWordList(text: string): PastedWord[] {
  const seen = new Set<string>();
  const out: PastedWord[] = [];
  for (const line of text.split(/\r?\n/)) {
    const [first = "", ...rest] = line.split("\t");

    const word = first
      .replace(/^\s*(?:\d+[.)]|[-*•])\s+/, "")
      .trim()
      .replace(/\s+/g, " ");
    const key = word.toLowerCase();
    if (!word || word.length > MAX_WORD || !/\p{L}/u.test(word) || seen.has(key)) continue;
    seen.add(key);
    const note = rest.join(" ").trim();
    out.push(note ? { word, note } : { word });
    if (out.length === MAX_PASTED) break;
  }
  return out;
}

const cell = (value: string | undefined) => (value ?? "").replace(/[\t\r\n]+/g, " ").trim();

export function toTsv(rows: readonly (readonly (string | undefined)[])[]): string {
  return rows.map((row) => row.map(cell).join("\t")).join("\n");
}

export const fileNameFor = (listName: string) =>
  `${
    listName
      .trim()
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, "-")
      .toLowerCase() || "liste"
  }.tsv`;
