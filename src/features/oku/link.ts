export function linkFrom(text: string): string | undefined {
  const candidate = /https?:\/\/\S+/i.exec(text)?.[0] ?? text.trim();
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(candidate) ? candidate : `https://${candidate}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function sharedWord(text: string): string | undefined {
  const word = text.trim().replace(/\s+/g, " ");
  if (!word || word.length > 60 || /https?:\/\/|www\./i.test(word)) return undefined;
  return word.split(" ").length <= 4 && /^[\p{L}][\p{L}\p{M}' -]*$/u.test(word) ? word : undefined;
}

export function fileNameOf(address: string): string {
  const last = new URL(address).pathname.split("/").pop() ?? "";
  try {
    return decodeURIComponent(last) || "kitap";
  } catch {
    return last || "kitap";
  }
}
