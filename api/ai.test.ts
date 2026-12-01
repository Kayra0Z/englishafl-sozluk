import { afterEach, describe, expect, it, vi } from "vitest";
import { clientAddress, createLimiter, isSameSite } from "./_guard";
import { envSlots, POST } from "./ai";

const request = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/ai", {
    method: "POST",
    headers: { "sec-fetch-site": "same-origin", "x-forwarded-for": "203.0.113.7", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const answer = async (response: Response) => ({ status: response.status, body: (await response.json()) as unknown });
const groqSays = (content: string, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("isSameSite", () => {
  const from = (headers: Record<string, string>) =>
    isSameSite(new Request("https://sozluk.englishafl.site/api/ai", { headers }));

  it("lets same-origin pages in and blocks other sites", () => {
    expect(from({ "sec-fetch-site": "same-origin" })).toBe(true);
    expect(from({ "sec-fetch-site": "cross-site" })).toBe(false);
    expect(from({ "sec-fetch-site": "same-site" })).toBe(false);
    expect(from({ "sec-fetch-site": "none" })).toBe(false);
  });

  it("falls back to origin header", () => {
    expect(from({ origin: "https://sozluk.englishafl.site" })).toBe(true);
    expect(from({ origin: "https://evil.example" })).toBe(false);
    expect(from({})).toBe(false);
  });
});

describe("createLimiter", () => {
  it("allows the limit per window and per key, then resets", () => {
    let now = 0;
    const limiter = createLimiter(2, 1000, () => now);
    expect([limiter.allow("a"), limiter.allow("a"), limiter.allow("a")]).toEqual([true, true, false]);
    expect(limiter.allow("b")).toBe(true);
    now = 1000;
    expect(limiter.allow("a")).toBe(true);
  });

  it("reads the caller address from the first forwarded hop", () => {
    const headers = { "x-forwarded-for": "203.0.113.7, 10.0.0.1" };
    expect(clientAddress(new Request("http://localhost/", { headers }))).toBe("203.0.113.7");
    expect(clientAddress(new Request("http://localhost/"))).toBe("unknown");
  });
});

describe("envSlots", () => {
  it("takes providers in order and skips those without a key", () => {
    expect(envSlots({})).toEqual([]);
    const slots = envSlots({ AI_PROVIDERS: "nobody, groq", GROQ_API_KEY: "k", GROQ_MODEL: "m" });
    expect(slots.map((s) => [s.provider.id, s.key, s.model])).toEqual([["groq", "k", "m"]]);
  });
});

describe("POST /api/ai", () => {
  it("refuses cross-site requests", async () => {
    const response = await POST(request({ task: "translate" }, { "sec-fetch-site": "cross-site" }));
    expect(await answer(response)).toEqual({ status: 403, body: { error: "forbidden" } });
  });

  it("refuses invalid tasks without calling a provider", async () => {
    vi.stubEnv("GROQ_API_KEY", "k");
    const fetcher = groqSays("{}");
    vi.stubGlobal("fetch", fetcher);
    for (const body of ["not json", [], { task: "poem" }, { prompt: "Write a poem" }, { task: "chart", word: "{}" }]) {
      expect(await answer(await POST(request(body)))).toEqual({ status: 400, body: { error: "invalid" } });
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("answers a valid task with the checked result", async () => {
    vi.stubEnv("GROQ_API_KEY", "k");
    vi.stubGlobal("fetch", groqSays('{"translation":"Merhaba."}'));
    const response = await POST(request({ task: "translate", text: "Hello.", from: "en", to: "tr" }));
    expect(await answer(response)).toEqual({ status: 200, body: { result: { translation: "Merhaba." } } });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns unavailable without a key and quota when rate-limited", async () => {
    const body = { task: "translate", text: "Hello.", from: "en", to: "tr" };
    vi.stubEnv("GROQ_API_KEY", "");
    expect(await answer(await POST(request(body)))).toEqual({ status: 503, body: { error: "unavailable" } });
    vi.stubEnv("GROQ_API_KEY", "k");
    vi.stubGlobal("fetch", groqSays("", 429));
    expect(await answer(await POST(request(body)))).toEqual({ status: 503, body: { error: "quota" } });
  });

  it("limits one address to ten requests a minute", async () => {
    const from = { "x-forwarded-for": "198.51.100.9" };
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await POST(request({ task: "poem" }, from))).status);
    expect(statuses.slice(0, 10).every((s) => s === 400)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});
