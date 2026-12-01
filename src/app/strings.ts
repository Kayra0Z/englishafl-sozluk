import { defineStrings } from "../lib/i18n";

export const SHELL = defineStrings({
  tr: {
    tabs: { sozluk: "Sözlük", listeler: "Listeler", oku: "Oku" },
    due: (n: number) => `${n} kelime tekrar bekliyor`,
    pickWord: "Bir kelime seçin",
    pickWordSearch: "Arama sonuçlarından ya da son aramalarınızdan bir kelime seçin; anlamı burada açılır.",
    pickList: "Bir liste seçin",
    pickListText: "Listedeki kelimeler burada görünür.",
    pickWordList: "Listeden bir kelime seçin; anlamı burada açılır.",
    install: {
      handle: "Kapatmak için aşağı kaydırın",
      title: "EnglishAFL Sözlük'ü yükleyin",
      ios: "Safari, ana ekrana eklenmemiş sitelerin verilerini bir hafta kullanılmazsa silebilir. Ana ekrana eklediğinizde listeleriniz ve kitaplarınız güvende kalır, uygulama çevrimdışı da açılır.",
      iosShare: ["Alttaki ", "Paylaş", " düğmesine dokunun."],
      iosAdd: ["", "Ana Ekrana Ekle", "'yi seçin."],
      ok: "Tamam",
      other:
        "Yüklenen uygulama ana ekrandan tek dokunuşla ve çevrimdışı açılır. Tarayıcı, yüklü uygulamanın listelerini ve kitaplarını yer açmak için silmez.",
      notNow: "Şimdi değil",
      install: "Yükle",
    },
  },
  en: {
    tabs: { sozluk: "Dictionary", listeler: "Lists", oku: "Read" },
    due: (n: number) => `${n} ${n === 1 ? "word" : "words"} due for review`,
    pickWord: "Pick a word",
    pickWordSearch: "Pick a word from the results or your recent searches; its meaning opens here.",
    pickList: "Pick a list",
    pickListText: "The list's words appear here.",
    pickWordList: "Pick a word from the list; its meaning opens here.",
    install: {
      handle: "Swipe down to close",
      title: "Install EnglishAFL Sözlük",
      ios: "Safari may delete the data of sites not added to the Home Screen after a week without use. Added to the Home Screen, your lists and books stay safe, and the app opens offline too.",
      iosShare: ["Tap ", "Share", " at the bottom."],
      iosAdd: ["Choose ", "Add to Home Screen", "."],
      ok: "OK",
      other:
        "The installed app opens from the home screen in one tap, and offline. The browser doesn't delete an installed app's lists and books to free space.",
      notNow: "Not now",
      install: "Install",
    },
  },
});
