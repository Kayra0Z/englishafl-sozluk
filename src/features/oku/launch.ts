import { create } from "zustand";
import { nav, WORD_ROUTE } from "../../app/nav";
import { tOf } from "../../lib/i18n";
import { notify } from "../../lib/platform";
import { LIB } from "../../lib/strings";
import { sharedWord } from "./link";

export const SHARE_CACHE = "share-target";

export const useIncoming = create<{ files: File[]; text?: string }>(() => ({ files: [] }));

interface LaunchParams {
  files: readonly FileSystemFileHandle[];
}
interface LaunchQueue {
  setConsumer: (consumer: (params: LaunchParams) => void) => void;
}

function deliver(incoming: { files: File[]; text?: string }) {
  const word = incoming.files.length === 0 && incoming.text ? sharedWord(incoming.text) : undefined;
  if (word) {
    nav.switchTab("sozluk");
    nav.push(WORD_ROUTE, word);
    return;
  }
  nav.switchTab("oku");
  useIncoming.setState(incoming);
}

async function takeShared(): Promise<{ files: File[]; text?: string }> {
  const cache = await caches.open(SHARE_CACHE);
  const files: File[] = [];
  let text: string | undefined;
  for (const request of await cache.keys()) {
    const response = await cache.match(request);
    if (!response) continue;
    if (new URL(request.url).pathname === "/share-target/text") text = await response.text();
    else {
      const name = decodeURIComponent(response.headers.get("x-name") ?? "kitap");
      files.push(new File([await response.blob()], name, { type: response.headers.get("content-type") ?? "" }));
    }
  }
  await caches.delete(SHARE_CACHE);
  return { files, text };
}

export async function handleLaunch(): Promise<void> {
  const queue = (window as Window & { launchQueue?: LaunchQueue }).launchQueue;
  queue?.setConsumer((params) => {
    if (params.files.length === 0) return;
    Promise.all(params.files.map((handle) => handle.getFile())).then(
      (files) => deliver({ files }),
      () => notify(tOf(LIB).fileOpenFailed),
    );
  });

  if (new URLSearchParams(location.search).get("ac") !== "paylasim") return;
  history.replaceState(history.state, "", location.pathname);
  if (!("caches" in window)) return;
  try {
    const shared = await takeShared();
    if (shared.files.length > 0 || shared.text) deliver(shared);
  } catch {
    notify(tOf(LIB).openFailed);
  }
}
