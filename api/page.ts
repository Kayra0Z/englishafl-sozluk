import { lookup } from "node:dns/promises";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { clientAddress, createLimiter, isSameSite } from "./_guard.js";

const MAX_BYTES = 15_000_000;
const TIMEOUT = 15_000;
const MAX_REDIRECTS = 5;
const TYPES =
  /^(text\/html|application\/xhtml\+xml|application\/atom\+xml|text\/plain|application\/pdf|application\/epub\+zip|application\/octet-stream|image\/)/i;

const HEADERS = {
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.9,tr;q=0.8",
  "upgrade-insecure-requests": "1",

  "sec-fetch-dest": "document",
  "sec-fetch-mode": "navigate",
  "sec-fetch-site": "none",
  "sec-fetch-user": "?1",
};

const perMinute = createLimiter(120, 60_000);
const perDay = createLimiter(2000, 86_400_000);

export type PageError =
  | "forbidden"
  | "rate-limited"
  | "invalid-url"
  | "blocked"
  | "not-found"
  | "refused"
  | "upstream"
  | "timeout"
  | "too-large"
  | "type";

export async function GET(request: Request): Promise<Response> {
  if (!isSameSite(request)) return fail(403, "forbidden");
  const address = clientAddress(request);
  const burst = perMinute.allow(address);
  if (!perDay.allow(address) || !burst) return fail(429, "rate-limited");
  let url: URL;
  try {
    url = new URL(new URL(request.url).searchParams.get("url") ?? "");
  } catch {
    return fail(400, "invalid-url");
  }
  const signal = AbortSignal.timeout(TIMEOUT);

  const jar = new Map<string, Map<string, string>>();
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!/^https?:$/.test(url.protocol) || url.username || url.password) return fail(400, "invalid-url");
      const literal = url.hostname.replace(/^\[|\]$/g, "");
      if (isIP(literal) && !isPublicAddress(literal)) return fail(403, "blocked");
      const cookie = cookieHeader(jar, url.hostname);
      const upstream = await transport.fetch(url, cookie ? { ...HEADERS, cookie } : HEADERS, signal);
      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get("location");
        if (!location) return fail(502, "upstream");
        keepCookies(jar, url.hostname, upstream.headers.getSetCookie?.() ?? []);
        url = new URL(location, url);
        continue;
      }
      if (upstream.status === 404 || upstream.status === 410) return fail(404, "not-found");
      const type = upstream.headers.get("content-type") ?? "application/octet-stream";
      if (!upstream.ok && !/html/i.test(type))
        return upstream.status < 500 ? fail(403, "refused") : fail(502, "upstream");
      if (!TYPES.test(type)) return fail(415, "type");
      if (Number(upstream.headers.get("content-length") ?? 0) > MAX_BYTES) return fail(413, "too-large");
      return new Response(upstream.body?.pipeThrough(atMost(MAX_BYTES)) ?? null, {
        headers: {
          "content-type": type,
          "x-final-url": url.href,
          "x-upstream-status": String(upstream.status),
          "cache-control": "no-store",
        },
      });
    }
    return fail(502, "upstream");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === BLOCKED) return fail(403, "blocked");
    return signal.aborted ? fail(504, "timeout") : fail(502, "upstream");
  }
}

const BLOCKED = "EBLOCKED";

export const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { all: true, family: options.family ?? 0 }).then(
    (addresses) => {
      const first = addresses[0];
      if (!first || !addresses.every((a) => isPublicAddress(a.address))) {
        callback(Object.assign(new Error(`${hostname} is not public`), { code: BLOCKED }), "", 0);
      } else if (options.all) callback(null, addresses);
      else callback(null, first.address, first.family);
    },
    (error: NodeJS.ErrnoException) => callback(error, "", 0),
  );
};

export const transport = {
  fetch(url: URL, headers: Record<string, string>, signal: AbortSignal): Promise<Response> {
    const send = url.protocol === "https:" ? httpsRequest : httpRequest;
    return new Promise((resolve, reject) => {
      const outgoing = send(
        url,
        { headers: { ...headers, "accept-encoding": "gzip, deflate, br" }, lookup: publicLookup, signal },
        (incoming) => resolve(toResponse(incoming)),
      );
      outgoing.on("error", reject);
      outgoing.end();
    });
  },
};

function toResponse(incoming: IncomingMessage): Response {
  const status = incoming.statusCode ?? 502;
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (value === undefined) continue;
    for (const one of Array.isArray(value) ? value : [value]) headers.append(name, one);
  }
  const encoding = headers.get("content-encoding")?.toLowerCase();
  const decoder =
    encoding === "gzip" || encoding === "x-gzip"
      ? createGunzip()
      : encoding === "deflate"
        ? createInflate()
        : encoding === "br"
          ? createBrotliDecompress()
          : undefined;
  if (decoder) headers.delete("content-encoding");
  const stream = decoder ? incoming.pipe(decoder) : incoming;
  const isEmpty = status === 204 || status === 205 || status === 304;
  if (isEmpty) incoming.resume();
  const body = isEmpty ? null : (Readable.toWeb(stream) as ReadableStream<Uint8Array>);
  return new Response(body, { status: Math.min(Math.max(status, 200), 599), headers });
}

export function keepCookies(jar: Map<string, Map<string, string>>, host: string, lines: readonly string[]) {
  for (const line of lines) {
    const pair = line.split(";")[0] ?? "";
    const at = pair.indexOf("=");
    if (at <= 0) continue;
    const cookies = jar.get(host) ?? new Map<string, string>();
    cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
    jar.set(host, cookies);
  }
}

export function cookieHeader(jar: ReadonlyMap<string, ReadonlyMap<string, string>>, host: string): string {
  const out: string[] = [];
  for (const [domain, cookies] of jar) {
    if (host !== domain && !host.endsWith(`.${domain}`)) continue;
    for (const [name, value] of cookies) out.push(`${name}=${value}`);
  }
  return out.join("; ");
}

function fail(status: number, error: PageError): Response {
  return Response.json({ error }, { status, headers: { "cache-control": "no-store" } });
}

function atMost(max: number): TransformStream<Uint8Array, Uint8Array> {
  let size = 0;
  return new TransformStream({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > max) controller.error(new Error("too-large"));
      else controller.enqueue(chunk);
    },
  });
}

const PRIVATE = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const) {
  PRIVATE.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 96],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  PRIVATE.addSubnet(network, prefix, "ipv6");
}

export function isPublicAddress(address: string): boolean {
  const plain = address.replace(/%.*$/, "");
  const family = isIP(plain);
  if (family === 0) return false;
  try {
    return !PRIVATE.check(plain, family === 4 ? "ipv4" : "ipv6");
  } catch {
    return false;
  }
}
