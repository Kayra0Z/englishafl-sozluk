const KEY = "dilsozluk-resume";
export const RESUME_FOR = 24 * 60 * 60 * 1000;

export interface Resume {
  key: string;

  at: number;
}

export function resumeTarget(stored: Resume | undefined, now: number, pathname: string, search: string) {
  if (!stored || search !== "" || (pathname !== "/" && pathname !== "")) return undefined;
  if (now - stored.at > RESUME_FOR || now < stored.at) return undefined;
  return /^\/oku\/kitap\/[^/]+$/.test(stored.key) ? stored.key : undefined;
}

function read(): Resume | undefined {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (typeof value !== "object" || value === null) return undefined;
    const { key, at } = value as Partial<Resume>;
    return typeof key === "string" && typeof at === "number" ? { key, at } : undefined;
  } catch {
    return undefined;
  }
}

export const opensOnWord = (pathname: string) => /^\/sozluk\/kelime\/[^/]+\/?$/.test(pathname);

export const resumePath = () => resumeTarget(read(), Date.now(), location.pathname, location.search);

export function rememberBook(key: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ key, at: Date.now() } satisfies Resume));
  } catch {}
}

export function forgetBook() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
