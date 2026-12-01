import { ImportError, type ImportedBook } from "../model";
import { bookFromHtml } from "./document";

const HUFF_CDIC = 17480;
const PALMDOC = 2;
const NONE = 1;

const u16 = (b: Uint8Array, at: number) => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const u32 = (b: Uint8Array, at: number) =>
  (((b[at] ?? 0) << 24) | ((b[at + 1] ?? 0) << 16) | ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0)) >>> 0;

export function palmDocDecompress(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(Math.max(4096, data.length * 8));
  let size = 0;
  const push = (byte: number) => {
    if (size < out.length) out[size++] = byte;
  };
  for (let i = 0; i < data.length; ) {
    const c = data[i++] ?? 0;
    if (c >= 1 && c <= 8) {
      for (let k = 0; k < c && i < data.length; k++) push(data[i++] ?? 0);
    } else if (c < 0x80) {
      push(c);
    } else if (c >= 0xc0) {
      push(0x20);
      push(c ^ 0x80);
    } else {
      const pair = (c << 8) | (data[i++] ?? 0);
      const distance = (pair >> 3) & 0x07ff;
      const length = (pair & 7) + 3;
      if (distance === 0 || distance > size) continue;
      for (let k = 0; k < length; k++) push(out[size - distance] ?? 0);
    }
  }
  return out.subarray(0, size);
}

export function trailingSize(record: Uint8Array, flags: number): number {
  const entry = (end: number) => {
    let result = 0;
    let shift = 0;
    for (let at = end - 1; at >= 0; at--) {
      const v = record[at] ?? 0;
      result |= (v & 0x7f) << shift;
      shift += 7;
      if (v & 0x80 || shift >= 28) break;
    }
    return result;
  };
  let size = 0;
  for (let bits = flags >> 1; bits; bits >>= 1) if (bits & 1) size += entry(record.length - size);
  if (flags & 1) size += ((record[record.length - size - 1] ?? 0) & 0x3) + 1;
  return Math.min(size, record.length);
}

const imageType = (b: Uint8Array) =>
  b[0] === 0xff && b[1] === 0xd8
    ? "image/jpeg"
    : b[0] === 0x89 && b[1] === 0x50
      ? "image/png"
      : b[0] === 0x47 && b[1] === 0x49
        ? "image/gif"
        : undefined;

export async function importMobi(bytes: Uint8Array, fileName: string): Promise<ImportedBook> {
  if (bytes.length < 78 || new TextDecoder("latin1").decode(bytes.subarray(60, 68)) !== "BOOKMOBI") {
    throw new ImportError("corrupt");
  }
  const count = u16(bytes, 76);
  const offsets = Array.from({ length: count }, (_, i) => u32(bytes, 78 + i * 8));
  const record = (i: number) => bytes.subarray(offsets[i] ?? bytes.length, offsets[i + 1] ?? bytes.length);
  const head = record(0);
  if (head.length < 16 + 24 || new TextDecoder("latin1").decode(head.subarray(16, 20)) !== "MOBI") {
    throw new ImportError("corrupt");
  }
  const compression = u16(head, 0);
  const textRecords = u16(head, 8);
  if (u16(head, 12) !== 0) throw new ImportError("drm");
  if (compression === HUFF_CDIC) throw new ImportError("compression");
  if (compression !== PALMDOC && compression !== NONE) throw new ImportError("corrupt");
  const headerLength = u32(head, 20);
  const encoding = u32(head, 28) === 65001 ? "utf-8" : "windows-1252";
  const firstImage = u32(head, 108);
  const extraFlags = headerLength >= 0xe4 && head.length > 0xf3 ? u16(head, 0xf2) : 0;

  const exth = new Map<number, Uint8Array>();
  if (u32(head, 128) & 0x40) {
    const start = 16 + headerLength;
    if (new TextDecoder("latin1").decode(head.subarray(start, start + 4)) === "EXTH") {
      const entries = u32(head, start + 8);
      let at = start + 12;
      for (let k = 0; k < entries && at + 8 <= head.length; k++) {
        const type = u32(head, at);
        const length = u32(head, at + 4);
        if (length < 8) break;
        if (!exth.has(type)) exth.set(type, head.subarray(at + 8, at + length));
        at += length;
      }
    }
  }
  const decoder = new TextDecoder(encoding);
  const text = (type: number) => {
    const value = exth.get(type);
    return value ? decoder.decode(value).trim() || undefined : undefined;
  };
  const fullName = decoder.decode(head.subarray(u32(head, 84), u32(head, 84) + u32(head, 88))).trim();

  const parts: Uint8Array[] = [];
  let total = 0;
  for (let i = 1; i <= textRecords && i < count; i++) {
    const raw = record(i);
    const body = raw.subarray(0, raw.length - trailingSize(raw, extraFlags));
    const plain = compression === PALMDOC ? palmDocDecompress(body) : body;
    parts.push(plain);
    total += plain.length;
  }
  const joined = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }
  if (total === 0) throw new ImportError("empty");
  const markup = decoder
    .decode(joined)
    .replace(/<mbp:pagebreak\s*\/?>/gi, "")
    .replace(/<\/?mbp:[^>]*>/gi, "");

  const doc = new DOMParser().parseFromString(markup, "text/html");
  const images = new Map<string, Blob>();
  const imageAt = (n: number) => {
    const data = n >= 1 ? record(firstImage + n - 1) : undefined;
    const type = data && imageType(data);
    return data && type ? new Blob([data.slice()], { type }) : undefined;
  };
  for (const img of doc.querySelectorAll("img")) {
    const recindex = img.getAttribute("recindex");
    const embed = /^kindle:embed:([0-9A-V]+)/i.exec(img.getAttribute("src") ?? "")?.[1];
    const n = recindex ? Number.parseInt(recindex, 10) : embed ? Number.parseInt(embed, 32) : Number.NaN;
    if (!Number.isFinite(n)) continue;
    const key = `record:${n}`;
    img.setAttribute("src", key);
    if (!images.has(key)) {
      const blob = imageAt(n);
      if (blob) images.set(key, blob);
    }
  }

  for (const link of doc.querySelectorAll("a[filepos]")) link.removeAttribute("href");

  const coverOffset = exth.get(201);
  const cover = coverOffset && coverOffset.length >= 4 ? imageAt(u32(coverOffset, 0) + 1) : undefined;
  return bookFromHtml(doc, {
    title: text(503) ?? fullName,
    author: text(100),
    lang: text(524),
    cover,
    fileName,
    images,
  });
}
