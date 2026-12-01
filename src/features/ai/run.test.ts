import { describe, expect, it } from "vitest";
import { ask, canRetry } from "./client";
import { OWN_PROVIDERS, ownCredentials } from "./own";
import { PROVIDERS, type Provider, ProviderError } from "./providers";
import { runTask } from "./run";

const input = { text: "Hello.", from: "en", to: "tr" };
const answers = (value: unknown): Provider => ({ id: "ok", complete: async () => value });
const fails = (kind: ProviderError["kind"]): Provider => ({
  id: kind,
  complete: async () => {
    throw new ProviderError(kind);
  },
});
const slot = (provider: Provider) => ({ provider, key: "k" });

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
  return { fetcher, calls };
}
const completion = (content: string) => ({ choices: [{ message: { content } }] });

describe("runTask", () => {
  it("refuses bad input without asking anyone", async () => {
    let asked = false;
    const provider: Provider = { id: "p", complete: async () => (asked = true) };
    expect(await runTask("translate", { text: "" }, [slot(provider)])).toEqual({ ok: false, error: "invalid" });
    expect(asked).toBe(false);
  });

  it("falls through a provider that is out of quota, down or answers badly", async () => {
    const good = answers({ translation: "Merhaba." });
    for (const first of [fails("quota"), fails("unavailable"), fails("invalid"), answers({ nonsense: true })]) {
      expect(await runTask("translate", input, [slot(first), slot(good)])).toEqual({
        ok: true,
        result: { translation: "Merhaba." },
      });
    }
  });

  it('says "quota" when any provider was out of quota, else "unavailable"', async () => {
    const quota = await runTask("translate", input, [slot(fails("quota")), slot(fails("unavailable"))]);
    expect(quota).toEqual({ ok: false, error: "quota" });
    expect(await runTask("translate", input, [slot(fails("unavailable"))])).toEqual({
      ok: false,
      error: "unavailable",
    });
    expect(await runTask("translate", input, [])).toEqual({ ok: false, error: "unavailable" });
  });
});

describe("the Groq provider", () => {
  const groq = PROVIDERS.groq as Provider;
  const request = { messages: [], schema: {}, schemaName: "translate", maxTokens: 100 };

  it("asks for strict JSON with the key and the model, and parses the answer", async () => {
    const { fetcher, calls } = fakeFetch(200, completion('{"translation":"Merhaba."}'));
    expect(await groq.complete(request, { key: "secret", model: "other" }, fetcher)).toEqual({
      translation: "Merhaba.",
    });
    const sent = JSON.parse(String(calls[0]?.init?.body)) as Record<string, unknown>;
    expect(calls[0]?.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(new Headers(calls[0]?.init?.headers).get("authorization")).toBe("Bearer secret");
    expect(sent.model).toBe("other");
    expect(sent.reasoning_effort).toBeUndefined();
    expect(sent.response_format).toEqual({
      type: "json_schema",
      json_schema: { name: "translate", strict: true, schema: {} },
    });
  });

  it("turns statuses and broken answers into failures", async () => {
    const kind = async (status: number, body: unknown) =>
      groq.complete(request, { key: "k" }, fakeFetch(status, body).fetcher).then(
        () => "ok",
        (e: unknown) => (e instanceof ProviderError ? e.kind : "other"),
      );
    expect(await kind(429, {})).toBe("quota");
    expect(await kind(400, {})).toBe("invalid");
    expect(await kind(401, {})).toBe("auth");
    expect(await kind(404, {})).toBe("unavailable");
    expect(await kind(500, "oops")).toBe("unavailable");
    expect(await kind(200, completion("not json"))).toBe("unavailable");
    expect(await kind(200, {})).toBe("unavailable");
    const offline: typeof fetch = async () => {
      throw new TypeError("network");
    };
    await expect(groq.complete(request, { key: "k" }, offline)).rejects.toMatchObject({ kind: "unavailable" });
  });
});

describe("ask", () => {
  const text = { text: "Hello.", from: "en", to: "tr" } as const;

  it("posts the task and its input to our server and checks the answer again", async () => {
    const { fetcher, calls } = fakeFetch(200, { result: { translation: "Merhaba." } });
    expect(await ask("translate", text, { fetcher })).toEqual({ ok: true, result: { translation: "Merhaba." } });
    expect(calls[0]?.url).toBe("/api/ai");
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ task: "translate", ...text });
    const wrong = fakeFetch(200, { result: { translation: 5 } }).fetcher;
    expect(await ask("translate", text, { fetcher: wrong })).toEqual({ ok: false, error: "unavailable" });
  });

  it("passes the server's error on, and treats anything else as unavailable", async () => {
    const limited = fakeFetch(429, { error: "rate-limited" }).fetcher;
    expect(await ask("translate", text, { fetcher: limited })).toEqual({ ok: false, error: "rate-limited" });
    const html = fakeFetch(502, "<html>Bad gateway</html>").fetcher;
    expect(await ask("translate", text, { fetcher: html })).toEqual({ ok: false, error: "unavailable" });
  });

  it("with the user's own key asks the provider directly, never our server", async () => {
    const { fetcher, calls } = fakeFetch(200, completion('{"translation":"Merhaba."}'));
    const result = await ask("translate", text, { fetcher, own: { provider: "groq", key: "mine" } });
    expect(result).toEqual({ ok: true, result: { translation: "Merhaba." } });
    expect(calls.map((c) => c.url)).toEqual(["https://api.groq.com/openai/v1/chat/completions"]);
  });
});

describe("the Anthropic provider", () => {
  const anthropic = PROVIDERS.anthropic as Provider;
  const request = {
    messages: [
      { role: "system" as const, content: "Translate." },
      { role: "user" as const, content: "Hello." },
    ],
    schema: { type: "object" },
    schemaName: "translate",
    maxTokens: 100,
  };
  const message = (text: string, stop = "end_turn") => ({
    stop_reason: stop,
    content: [
      { type: "thinking", thinking: "" },
      { type: "text", text },
    ],
  });

  it("sends the key from the browser, the system text apart, and asks for the schema", async () => {
    const { fetcher, calls } = fakeFetch(200, message('{"translation":"Merhaba."}'));
    expect(await anthropic.complete(request, { key: "secret" }, fetcher)).toEqual({ translation: "Merhaba." });
    const headers = new Headers(calls[0]?.init?.headers);
    const sent = JSON.parse(String(calls[0]?.init?.body)) as Record<string, unknown>;
    expect(calls[0]?.url).toBe("https://api.anthropic.com/v1/messages");
    expect(headers.get("x-api-key")).toBe("secret");
    expect(headers.get("anthropic-dangerous-direct-browser-access")).toBe("true");
    expect(sent.system).toBe("Translate.");
    expect(sent.messages).toEqual([{ role: "user", content: "Hello." }]);
    expect(sent.output_config).toEqual({ effort: "low", format: { type: "json_schema", schema: { type: "object" } } });
  });

  it("tells a refused key, a decline and an overload apart", async () => {
    const kind = async (status: number, body: unknown) =>
      anthropic.complete(request, { key: "k" }, fakeFetch(status, body).fetcher).then(
        () => "ok",
        (e: unknown) => (e instanceof ProviderError ? e.kind : "other"),
      );
    expect(await kind(401, {})).toBe("auth");
    expect(await kind(429, {})).toBe("quota");
    expect(await kind(529, {})).toBe("unavailable");
    expect(await kind(200, message("", "refusal"))).toBe("invalid");
    expect(await kind(200, message("not json"))).toBe("unavailable");
  });
});

describe("the user's own key", () => {
  const settings = { aiMode: "byok" as const, aiProvider: "google", aiKeys: {}, aiModels: {}, aiKey: "" };

  it("is used only in own-key mode, for the chosen provider, once it has a key", () => {
    expect(ownCredentials(settings)).toBeUndefined();
    const withKey = { ...settings, aiKeys: { google: "g-key", openai: "o-key" }, aiModels: { google: " flash-x " } };
    expect(ownCredentials(withKey)).toEqual({ provider: "google", key: "g-key", model: "flash-x" });
    expect(ownCredentials({ ...withKey, aiMode: "free" })).toBeUndefined();
    expect(ownCredentials({ ...withKey, aiProvider: "gone" })).toEqual({ provider: "openai", key: "o-key" });
  });

  it("still reads a Groq key saved before providers could be chosen", () => {
    expect(ownCredentials({ ...settings, aiProvider: "groq", aiKey: "old" })).toEqual({ provider: "groq", key: "old" });
  });

  it("can name every provider it offers", () => {
    expect(OWN_PROVIDERS.every((p) => PROVIDERS[p.id] !== undefined)).toBe(true);
  });

  it("says when the key was refused or is out of quota, in its own words", async () => {
    const own = { provider: "openai", key: "bad" };
    const text = { text: "Hello.", from: "en", to: "tr" } as const;
    const refused = await ask("translate", text, { own, fetcher: fakeFetch(401, {}).fetcher });
    expect(refused).toEqual({ ok: false, error: "auth" });
    expect(canRetry("auth")).toBe(false);
    const limited = await ask("translate", text, { own, fetcher: fakeFetch(429, {}).fetcher });
    expect(limited).toEqual({ ok: false, error: "own-quota" });
  });
});
