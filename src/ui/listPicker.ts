import { create } from "zustand";

export const useListPicker = create<{ word: string; isOpen: boolean }>(() => ({ word: "", isOpen: false }));

export const listPicker = {
  open: (word: string) => useListPicker.setState({ word, isOpen: true }),
  close: () => useListPicker.setState({ isOpen: false }),
};
