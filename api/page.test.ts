import { afterEach, describe, expect, it, vi } from "vitest";
import { cookieHeader, GET, isPublicAddress, keepCookies, transport } from "./page";

describe("isPublicAddress", () => {
  it("refuses loopback, private, link-local and mapped addresses", () => {
    for (const address of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0"]) {
      expect(isPublicAddress(address)).toBe(false);
    }
    for (const address of ["::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "100.64.0.1"]) {
      expect(isPublicAddress(address)).toBe(false);
    }
    expect(isPublicAddress("192.0.2.10")).toBe(false);
    for (const address of [
      "93.184.216.34",
      "8.8.8.8",
      "2606:2800:220:1:248:1893:25c8:1946",
      "172.32.0.1",
      "192.0.66.177",
    ]) {
      expect(isPublicAddress(address)).toBe(true);
    }
  });

  it("refuses a private address however it is spelled, as the URL parser hands it over", () => {
    for (const url of [
      "http://[::ffff:127.0.0.1]/",
      "http://[::ffff:169.254.169.254]/",
      "http://[::ffff:10.0.0.1]/",
      "http://[::127.0.0.1]/",
      "http://[64:ff9b::7f00:1]/",
      "http://[2002:7f00:1::]/",
      "http://[0:0:0:0:0:0:0:1]/",
      "http://2130706433/",
      "http://0x7f.1/",
      "http://127.1/",
    ]) {
      const literal = new URL(url).hostname.replace(/^\[|\]$/g, "");
      expect(isPublicAddress(literal), url).toBe(false);
    }
    for (const address of ["::ffff:7f00:1", "::ffff:a9fe:a9fe", "fe80::1%eth0", "not an address", ""]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
    expect(isPublicAddress("::ffff:8.8.8.8")).toBe(true);
    expect(isPublicAddress(new URL("http://[::ffff:8.8.8.8]/").hostname.replace(/^\[|\]$/g, ""))).toBe(true);
  });
});

describe("GET /api/page", () => {
  let caller = 0;

  const ours = (url: string, from = `10.0.0.${++caller}`) =>
    new Request(`http://localhost/api/page?url=${encodeURIComponent(url)}`, {
      headers: { "sec-fetch-site": "same-origin", "x-forwarded-for": from },
    });
  const call = async (url: string) => {
    const response = await GET(ours(url));
    return { status: response.status, body: (await response.json()) as unknown };
  };
  const answer = (response: () => Response) => vi.spyOn(transport, "fetch").mockImplementation(async () => response());

  afterEach(() => vi.restoreAllMocks());

  it("refuses requests that don't come from our own pages", async () => {
    const page = "http://localhost/api/page?url=http%3A%2F%2F93.184.216.34%2F";
    const cross = await GET(new Request(page, { headers: { "sec-fetch-site": "cross-site" } }));
    expect(cross.status).toBe(403);
    expect(await cross.json()).toEqual({ error: "forbidden" });
    expect((await GET(new Request(page))).status).toBe(403);
  });

  it("limits how often one address may ask", async () => {
    answer(() => new Response("ok", { headers: { "content-type": "text/plain" } }));
    const statuses: number[] = [];
    for (let i = 0; i < 121; i++) statuses.push((await GET(ours("http://93.184.216.34/", "10.9.9.9"))).status);
    expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(true);
    expect(statuses[120]).toBe(429);
    expect((await GET(ours("http://93.184.216.34/", "10.9.9.10"))).status).toBe(200);
  });

  it("refuses what isn't a public http(s) address, without fetching it", async () => {
    expect(await call("not a url")).toEqual({ status: 400, body: { error: "invalid-url" } });
    expect(await call("file:///etc/passwd")).toEqual({ status: 400, body: { error: "invalid-url" } });
    expect(await call("http://user:pass@example.com/")).toEqual({ status: 400, body: { error: "invalid-url" } });
    expect(await call("http://127.0.0.1:5174/")).toEqual({ status: 403, body: { error: "blocked" } });
    expect(await call("http://[::1]/")).toEqual({ status: 403, body: { error: "blocked" } });
    const fetched = answer(() => new Response("inside", { headers: { "content-type": "text/plain" } }));
    expect(await call("http://[::ffff:127.0.0.1]/")).toEqual({ status: 403, body: { error: "blocked" } });
    expect(await call("http://[::ffff:169.254.169.254]/")).toEqual({ status: 403, body: { error: "blocked" } });
    expect(fetched).not.toHaveBeenCalled();
  });

  it("checks a name's address when connecting to it", async () => {
    expect(await call("http://localhost:5174/")).toEqual({ status: 403, body: { error: "blocked" } });
  });

  it("passes on an HTML page the site answered with an error status, and says which", async () => {
    const html = "<html><body><article>The article is here anyway.</article></body></html>";
    answer(() => new Response(html, { status: 403, headers: { "content-type": "text/html" } }));
    const response = await GET(ours("http://93.184.216.34/a"));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-upstream-status")).toBe("403");
    expect(await response.text()).toBe(html);
  });

  it("calls a non-HTML 4xx refused and a 5xx unreachable", async () => {
    for (const [status, expected] of [
      [403, { status: 403, body: { error: "refused" } }],
      [503, { status: 502, body: { error: "upstream" } }],
    ] as const) {
      answer(() => Response.json({}, { status }));
      expect(await call("http://93.184.216.34/a")).toEqual(expected);
    }
  });

  it("streams the body and fails it past the size limit", async () => {
    const big = new Uint8Array(16_000_000);
    answer(() => new Response(big, { headers: { "content-type": "application/pdf" } }));
    const response = await GET(ours("http://93.184.216.34/book.pdf"));
    expect(response.status).toBe(200);
    await expect(response.arrayBuffer()).rejects.toThrow();
  });
});

describe("cookies within one fetch", () => {
  it("sends back what a site set while redirecting, to that site and its subdomains only", () => {
    const jar = new Map<string, Map<string, string>>();
    keepCookies(jar, "example.com", ["consent=yes; Path=/; Secure", "id=42; HttpOnly", "broken"]);
    expect(cookieHeader(jar, "www.example.com")).toBe("consent=yes; id=42");
    expect(cookieHeader(jar, "example.com")).toBe("consent=yes; id=42");
    expect(cookieHeader(jar, "elsewhere.org")).toBe("");

    keepCookies(jar, "sub.example.com", ["secret=1"]);
    expect(cookieHeader(jar, "example.com")).toBe("consent=yes; id=42");
    expect(cookieHeader(jar, "sub.example.com")).toBe("consent=yes; id=42; secret=1");
  });
});
