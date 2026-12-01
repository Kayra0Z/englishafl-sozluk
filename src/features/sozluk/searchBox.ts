import { create } from "zustand";
import { nav } from "../../app/nav";
import { useScreen } from "../../app/TabStack";
import { useIsCompact } from "../../lib/platform";

export const useSearchRequest = create<{ word: string | null }>(() => ({ word: null }));

export function takeSearchRequest(): string | null {
  const { word } = useSearchRequest.getState();
  if (word !== null) useSearchRequest.setState({ word: null });
  return word;
}

export function useBackToSearch(): (word: string) => void {
  const { tab, depth } = useScreen();
  const isCompact = useIsCompact();
  const isSearchBeside = tab === "sozluk" && depth === 1 && !isCompact;
  return (word) => {
    useSearchRequest.setState({ word });
    if (isSearchBeside) return;
    nav.switchTab("sozluk");
    nav.popToRoot();
  };
}
