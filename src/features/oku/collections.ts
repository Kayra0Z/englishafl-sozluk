import type { Book } from "../../lib/db";

export const COLLECTION_MAX = 40;

const collator = new Intl.Collator("tr", { sensitivity: "base", numeric: true });

export const cleanName = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, COLLECTION_MAX);

const same = (a: string, b: string) => collator.compare(a, b) === 0;

export function collectionsOf(books: readonly Pick<Book, "collections">[]): { name: string; count: number }[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const book of books) {
    for (const name of new Set(book.collections ?? [])) {
      const key = name.toLocaleLowerCase("tr");
      const known = counts.get(key);
      if (known) known.count++;
      else counts.set(key, { name, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => collator.compare(a.name, b.name));
}

export const isIn = (book: Pick<Book, "collections">, name: string) =>
  (book.collections ?? []).some((c) => same(c, name));

export function toggled(names: readonly string[] | undefined, name: string, on: boolean): string[] | undefined {
  const kept = (names ?? []).filter((c) => !same(c, name));
  const out = on ? [...kept, cleanName(name)] : kept;
  return out.length > 0 ? out : undefined;
}

export function renamed(names: readonly string[] | undefined, from: string, to: string): string[] | undefined {
  if (!names?.some((c) => same(c, from))) return names ? [...names] : undefined;
  return toggled(toggled(names, from, false), to, true);
}
