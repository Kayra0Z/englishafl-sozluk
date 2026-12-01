export interface Recordings {
  us?: string | undefined;
  uk?: string | undefined;
}

export interface CommonsPage {
  title?: string;
  imageinfo?: { url?: string }[];
}

export const commonsQuery = (word: string) =>
  "https://en.wiktionary.org/w/api.php?action=query&format=json&formatversion=2&origin=*&generator=images" +
  `&gimlimit=50&prop=imageinfo&iiprop=url&titles=${encodeURIComponent(word)}`;

export function mp3Of(url: string): string | undefined {
  const match = /^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/([0-9a-f]\/[0-9a-f]{2})\/([^/?#]+)/.exec(url);
  if (!match) return undefined;
  const [, base, path, name] = match;
  return name?.endsWith(".mp3") ? `${base}/${path}/${name}` : `${base}/transcoded/${path}/${name}/${name}.mp3`;
}

const AUDIO = /\.(ogg|oga|wav|flac|mp3|opus)$/i;

export function recordingsFrom(pages: CommonsPage[], word: string, lang: "en" | "de" = "en"): Recordings {
  const files = pages.flatMap((page) => {
    const name = page.title?.replace(/^File:/, "") ?? "";
    const url = page.imageinfo?.[0]?.url;
    const mp3 = url && AUDIO.test(name) ? mp3Of(url) : undefined;
    return mp3 ? [{ name: name.toLowerCase().replace(/_/g, " "), mp3 }] : [];
  });
  const plain = word.trim().toLowerCase();
  const pick = (prefix: RegExp) => {
    const matching = files.filter((f) => prefix.test(f.name));
    const own = matching.find((f) => f.name.replace(prefix, "").replace(AUDIO, "") === plain);
    return (own ?? matching[0])?.mp3;
  };
  if (lang === "de") {
    const german = pick(/^de-/) ?? pick(/^ll-q188 \(deu\)-[^-]+-/);
    return { us: german, uk: german };
  }
  const us = pick(/^en-us-/);
  const uk = pick(/^en-(uk|gb)-/);
  if (us || uk) return { us, uk };
  const any = pick(/^ll-q1860 \(eng\)-[^-]+-/);
  return { us: any, uk: any };
}

const RETRY_DELAYS = [700, 2500];
const MAX_RETRY_AFTER = 5000;

export function retryDelay(attempt: number, retryAfter?: string | null): number | null {
  const base = RETRY_DELAYS[attempt];
  if (base === undefined) return null;
  const seconds = Number(retryAfter);
  return retryAfter && Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_RETRY_AFTER) : base;
}
