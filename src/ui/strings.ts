import { defineStrings } from "../lib/i18n";

export const COMMON = defineStrings({
  tr: {
    settings: "Ayarlar",
    back: "Geri",
    cancel: "İptal",
    retry: "Tekrar dene",
    close: "Kapat",
    undo: "Geri al",
    loadFailed: "Sayfa yüklenemedi",
    somethingWrong: "Bir sorun oluştu",
    checkConnection: "İnternet bağlantınızı kontrol edip tekrar deneyin. Verileriniz güvende.",
    unexpected: "Bu sayfa beklenmedik bir hatayla karşılaştı. Verileriniz güvende.",
  },
  en: {
    settings: "Settings",
    back: "Back",
    cancel: "Cancel",
    retry: "Try again",
    close: "Close",
    undo: "Undo",
    loadFailed: "The page couldn't load",
    somethingWrong: "Something went wrong",
    checkConnection: "Check your internet connection and try again. Your data is safe.",
    unexpected: "This page ran into an unexpected error. Your data is safe.",
  },
});
