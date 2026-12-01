<div align="center">
  <img src="public/icon-192.png" alt="EnglishAFL Sözlük icon" width="72" height="72" />
  <h1>EnglishAFL Sözlük</h1>
  <p>Free English-Turkish dictionary, e-book reader and flashcard app that works offline in the browser.</p>
  <p>
    <a href="https://sozluk.englishafl.site"><strong>Open the app</strong></a> ·
    <a href="#türkçe">Türkçe</a> ·
    <a href="#run-it-locally">Run it locally</a> ·
    <a href="#dictionary-data">Dictionary data</a> ·
    <a href="#license-and-credits">License</a>
  </p>
</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/screenshots/dictionary-dark.png" />
  <img alt="EnglishAFL Sözlük word page for 'abandon' with Turkish meanings, IPA and its YDT/YDS exam card" src=".github/screenshots/dictionary-light.png" width="100%" />
</picture>

EnglishAFL Sözlük is a free English-Turkish dictionary, e-book reader and vocabulary trainer for Turkish speakers learning English, including people preparing for the YDT, YDS and YÖKDİL exams. It is a web app that installs like a phone app (PWA) and keeps working offline once its dictionary is downloaded. There is no account: word lists, flashcards, books and highlights are stored in the browser on your device. The live version at [sozluk.englishafl.site](https://sozluk.englishafl.site) has about 168,000 English words. This repository is its source code under GPL-3.0, with a smaller dictionary bundled so it runs right after cloning.

English is learned by reading it, so the dictionary sits inside the reader: tap a word in a book or an article, read its meaning in a small card, keep reading, and study the words you saved later with spaced-repetition flashcards.

## Türkçe

EnglishAFL Sözlük, İngilizce öğrenenler ve YDT, YDS, YÖKDİL'e hazırlananlar için ücretsiz bir İngilizce-Türkçe sözlük, e-kitap okuyucu ve kelime çalışma uygulaması. Tarayıcıda çalışır, telefona uygulama gibi kurulabilir ve sözlüğü indirdikten sonra internet olmadan da kullanılır. Hesap açmanız gerekmez; listeleriniz, kartlarınız ve kitaplarınız yalnızca sizin cihazınızda durur.

Kitapta ya da makalede bir kelimeye dokunduğunuzda anlamı sayfadan çıkmadan açılır, kaydettiğiniz kelimeleri sonra FSRS kartlarıyla çalışırsınız. 2018–2026 arasındaki YDT ve YDS sınavlarında çıkan 3677 kelime ve kalıbın sınavdaki anlamları, örnek cümleleri ve kaç sınavda çıktığı kelime sayfasında yazar.

Kullanmak için bir şey kurmanız gerekmiyor: **[sozluk.englishafl.site](https://sozluk.englishafl.site)**. Bu repo uygulamanın kaynak kodu. YDT/YDS kelime listelerinin PDF ve Anki sürümleri [englishafl.site](https://englishafl.site) adresinde.

## What it does

<table>
  <tr>
    <td width="50%" valign="top">
      <img src=".github/screenshots/reader-peek.png" alt="Reader showing Alice in Wonderland with the Word Peek card open on 'remarkable'" width="100%" />
      <br />
      <sub>Reader: tapping a word opens Word Peek without leaving the page.</sub>
    </td>
    <td width="50%" valign="top">
      <img src=".github/screenshots/lists-study.png" alt="Lists screen with the YDT/YDS word list and the ready-made lists" width="100%" />
      <br />
      <sub>Lists: ready-made YDT/YDS lists next to your own, with study and spelling practice.</sub>
    </td>
  </tr>
</table>

### Dictionary

- One search box for both directions. Turkish works without Turkish letters (`kosmak` finds *koşmak*), inflected forms lead to the base word (`abandoned` finds *abandon*), and misspellings get suggestions.
- Word pages have US and UK IPA, recorded pronunciations from Wikimedia Commons (the device voice when there is none), inflections, English definitions and example sentences.
- The 3,677 words and phrases from the 2018–2026 YDT and YDS papers also show their exam meanings, an example sentence for each, synonyms, word family and how many papers they appeared in.
- A word can be shared as a PNG card or opened in other dictionaries such as Cambridge, Oxford Learner's, Tureng and YouGlish.
- Three modes: Türkçe → English, English → English and English → Deutsch (beta). The interface is in Turkish or English.

### Reader

- Opens EPUB, PDF, MOBI/AZW3, FB2, DOCX, HTML, Markdown and TXT files, and web articles from a link. Books are parsed on the device by the app's own EPUB, MOBI, FB2, DOCX and ZIP readers; PDFs go through pdf.js and are reflowed into text, articles through Mozilla Readability.
- Word Peek shows a word's meaning and pronunciation and saves it to a list. With AI set up it also explains the meaning in that sentence, and sentences can be translated by AI or by the browser's built-in translator where Chrome has one.
- Discover (Keşfet) finds free things to read: Project Gutenberg books and articles from Wikipedia, Simple English Wikipedia, Wikinews, Wikivoyage and PLOS.
- Highlights and notes, read aloud with the device voice, paged or scrolling layout, Paper, Sepia, Night and Black themes, and Source Serif 4, Atkinson Hyperlegible Next and OpenDyslexic fonts.

### Lists and study

- Ready-made lists: YDT/YDS words (1,300), the extended list (3,239), phrasal verbs (160), prepositions (238) and conjunctions (65), plus CEFR B2–C1 (3,373) and NAWL (959).
- Flashcards scheduled with FSRS ([ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs)). A word has one card however many lists it is in. On a keyboard, Space shows the answer, 1 to 4 grade it and U undoes.
- Spelling practice: hear a word, type it, and see the difference letter by letter.
- Lists export as TSV or a printable PDF. Everything (lists, cards, books, highlights) backs up to one file that restores on another device.

### AI (optional)

Word study charts, the meaning of a word in its sentence, and sentence translation. You bring your own key for OpenAI, Anthropic, Google Gemini, Groq or OpenRouter; it stays in the browser and requests go straight to the provider. A self-hosted copy can also answer through its own `/api/ai` with a server key.

## Run it locally

You need Node.js 22 or newer and [pnpm](https://pnpm.io).

```bash
git clone https://github.com/Kayra0Z/englishafl-sozluk.git
cd englishafl-sozluk
pnpm install
pnpm dev
```

`pnpm dev` also serves the functions in `api/`, so article import and the word pages (`/api/word?w=abandon`) work locally. For the AI proxy, copy `.env.example` to `.env.local` and fill in one provider key.

| Command | What it does |
| :--- | :--- |
| `pnpm dev` | Dev server on your LAN (`--host`), so you can open it on a phone |
| `pnpm build` | Type check, then the production PWA in `dist/` with the sitemap |
| `pnpm preview` | Serves `dist/` |
| `pnpm verify` | Type check, Biome lint and the Vitest suite |

## Dictionary data

The repository holds a sample Türkçe → English dictionary of 3,677 headwords, built from the EnglishAFL YDT/YDS data in `public/exam/`, plus the ready-made lists in `public/lists/`. Search, the reader and the lists all work with it, but a word outside that set is not found.

The full dictionary, the English definitions, example sentences and the English → English and English → Deutsch modes are only on [sozluk.englishafl.site](https://sozluk.englishafl.site). Here the mode picker offers Türkçe → English alone, and word pages leave out the parts that have no data.

## Deploying

The repository deploys to Vercel as it is. `vercel.json` has the rewrites and security headers, and `api/` has three functions: `word` renders a plain HTML page for each word so search engines can index it, `page` fetches articles for the reader (with SSRF checks), and `ai` is the optional AI proxy. Set a provider key such as `GROQ_API_KEY` only if you want that proxy.

On your own domain, change the site address in `api/_word.ts` (the sitemap uses it too), `index.html`, `public/opensearch.xml`, `public/robots.txt`, `src/features/sozluk/shareCard.ts` and `src/styles/print.css`.

## How it is built

- React 19 with the React Compiler, strict TypeScript and Vite. The UI is Material 3 from [M3E](https://github.com/matraic/m3e) web components, styled with CSS Modules on `--md-sys-*` tokens.
- The dictionary is static: content-hashed JSON files sharded by the first two letters, so a lookup is one small request and the whole dictionary can be cached by the service worker (Workbox through vite-plugin-pwa). There is no database server.
- User data lives in IndexedDB through Dexie; settings are a persisted zustand store. Navigation is a small stack navigator of its own (`src/app/nav.ts`).
- Vitest with jsdom and fake-indexeddb for tests, with sample books in `tests/fixtures/`. Biome for lint and format.

```text
src/app        shell, navigation, onboarding, theme
src/features   sozluk (dictionary), oku (reader), listeler (lists, study), ai, ayarlar (settings)
src/lib        Dexie schema, settings, modes, backup, i18n
src/ui         shared components
api/           Vercel functions: word pages, article fetcher, AI proxy
scripts/       sitemap and icon subset, run by the build
```

## Status

I'm not running this as a community project, and the live app is developed in a private copy, so this repository can fall behind it. Issues and pull requests may go unanswered. Fork it and change whatever you like under the license.

## More from EnglishAFL

Free YDT/YDS resources, each with a PDF, TXT, CSV and an Anki deck:

| Resource | Size | Links |
| :--- | :--- | :--- |
| YDT and YDS Word List | 3,239 words | [Site](https://englishafl.site/sayfalar/ydt-kelime-listesi/) · [GitHub](https://github.com/Kayra0Z/ydt-kelime-listesi) |
| YDT Phrasal Verb List | 160 phrasal verbs | [Site](https://englishafl.site/sayfalar/ydt-phrasal-verb-listesi/) · [GitHub](https://github.com/Kayra0Z/ydt-phrasal-verb-listesi) |
| YDT Preposition List | 250 patterns | [Site](https://englishafl.site/sayfalar/ydt-preposition-listesi/) · [GitHub](https://github.com/Kayra0Z/ydt-preposition-listesi) |
| YDT Conjunctions List | 79 conjunctions | [Site](https://englishafl.site/sayfalar/ydt-baglaclar-listesi/) · [GitHub](https://github.com/Kayra0Z/ydt-baglaclar-listesi) |

Made by Kayra Y. · [englishafl.site](https://englishafl.site) · [Telegram channel](https://t.me/s/englishafl) · Telegram DM: [@dreampiuv](https://t.me/dreampiuv)

## License and credits

The code and the EnglishAFL YDT/YDS data are licensed under the [GNU General Public License v3.0](LICENSE).

The sample dictionary uses IPA, inflections and frequencies from ipa-dict (MIT), AGID, WordNet, the michmech lemmatization lists (ODbL 1.0) and wordfreq (CC BY-SA 4.0); the lists use CEFR-J / Octanove and NAWL (CC BY-SA 4.0). Their notices are in [`NOTICE.md`](NOTICE.md). The fonts (Source Serif 4, Atkinson Hyperlegible Next, OpenDyslexic) are under the SIL Open Font License 1.1.
