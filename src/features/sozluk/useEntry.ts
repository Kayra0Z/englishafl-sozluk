import { useEffect, useState } from "react";
import { useSettings } from "../../lib/settings";
import { type DictionaryEntry, type KnownEntry, lookup, lookupKnown } from "./dictionary";

export type LookupState<T> =
  | { status: "loading" }
  | { status: "ready"; entry: T }
  | { status: "missing" }
  | { status: "error" };
export type EntryState = LookupState<DictionaryEntry>;

function useLookup<T>(
  key: string,
  find: (key: string) => Promise<T | null>,
): { state: LookupState<T>; retry: () => void } {
  const [state, setState] = useState<LookupState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const mode = useSettings((s) => s.mode);
  const uiLanguage = useSettings((s) => s.uiLanguage);

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    if (!key) {
      setState({ status: "missing" });
      return;
    }
    let isCurrent = true;
    setState({ status: "loading" });
    find(key)
      .then((entry) => isCurrent && setState(entry ? { status: "ready", entry } : { status: "missing" }))
      .catch(() => isCurrent && setState({ status: "error" }));
    return () => {
      isCurrent = false;
    };
  }, [key, attempt, mode, uiLanguage]);

  return { state, retry: () => setAttempt((n) => n + 1) };
}

export const useEntry = (word: string) => useLookup(word, lookup);

export const useKnownEntry = (term: string) => useLookup<KnownEntry>(term, lookupKnown);
