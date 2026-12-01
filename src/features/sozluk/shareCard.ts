import { tOf } from "../../lib/i18n";
import { LANGUAGE_NAMES } from "../../lib/languages";
import { activeMode } from "../../lib/modes";
import { useSettings } from "../../lib/settings";
import { AI } from "../ai/strings";
import type { Chart, ChartMode } from "../ai/tasks";
import { type DictionaryEntry, isCommon } from "./dictionary";
import { type CefrLevel, type ExamEntry, examParts } from "./exam";
import { type Example, loadExamples } from "./examples";
import { SOZLUK } from "./strings";

const WIDTH = 1080;
const HEIGHT = 1350;
const FRAME = 44;
const MARGIN = 96;
const MEASURE = WIDTH - 2 * MARGIN;
const CONTENT_TOP = MARGIN + 92;
const CONTENT_BOTTOM = HEIGHT - MARGIN - 96;
const SITE = "sozluk.englishafl.site";
const NAME = "EnglishAFL Sözlük";
const ICON = "/icon-192.png";
const ICON_SIZE = 42;
const LABEL_SIZE = 28;
const RULE_WIDTH = 2;

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

type TextSpan = { text: string; font: string; color: string };
type Row =
  | { text: string; font: string; color: string; height: number; x?: number }
  | { spans: TextSpan[]; height: number; x?: number }
  | { note: string[]; font: string; color: string; lineHeight: number; accent: string }
  | { pills: { text: string; fill: string; color: string }[]; height: number }
  | { gap: number }
  | { rule: true; accent?: boolean };

const rowHeight = (row: Row) =>
  "gap" in row
    ? row.gap
    : "rule" in row
      ? row.accent
        ? 4
        : RULE_WIDTH
      : "note" in row
        ? row.note.length * row.lineHeight + 16
        : row.height;

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    if (!word) continue;
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width || !line) {
      line = next;
      continue;
    }
    lines.push(line);
    line = word;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && line) lines.push(line);
  else if (line && lines.length === maxLines) {
    let last = lines.pop() ?? "";
    while (last.includes(" ") && ctx.measureText(`${last}…`).width > width) last = last.slice(0, last.lastIndexOf(" "));
    lines.push(`${last.replace(/[\s,;:]+$/, "")}…`);
  }
  return lines;
}

function wrapBoldSentence(
  ctx: CanvasRenderingContext2D,
  sentence: string,
  width: number,
  maxLines: number,
  normalFont: string,
  boldFont: string,
  normalColor: string,
  boldColor: string,
  lineHeight: number,
): Row[] {
  const tokens: { text: string; bold: boolean }[] = [];
  for (const part of examParts(sentence)) {
    for (const chunk of part.text.split(/(\s+)/)) {
      if (chunk) tokens.push({ text: chunk, bold: part.bold });
    }
  }
  const lines: TextSpan[][] = [];
  let current: TextSpan[] = [];
  let currentW = 0;
  for (const tok of tokens) {
    const isSpace = /^\s+$/.test(tok.text);
    if (isSpace && current.length === 0) continue;
    const font = tok.bold ? boldFont : normalFont;
    ctx.font = font;
    const w = ctx.measureText(tok.text).width;
    if (current.length > 0 && currentW + w > width && !isSpace) {
      lines.push(current);
      if (lines.length >= maxLines) {
        current = [];
        break;
      }
      current = [];
      currentW = 0;
    }
    const span: TextSpan = { text: tok.text, font, color: tok.bold ? boldColor : normalColor };
    const prev = current.at(-1);
    if (prev && prev.font === span.font && prev.color === span.color) prev.text += span.text;
    else current.push(span);
    currentW += w;
  }
  if (current.length > 0 && lines.length < maxLines) lines.push(current);
  return lines.map((spans) => ({ spans, height: lineHeight }));
}

async function pickExample(word: string): Promise<Example | undefined> {
  const rows = await loadExamples(word).catch(() => []);
  return rows.filter(([english]) => english.length <= 92).sort((x, y) => x[0].length - y[0].length)[0];
}

export interface ShareCardOptions {
  ipaGb?: string | undefined;
  exam?: ExamEntry | null | undefined;
  cefr?: CefrLevel | undefined;
}

export async function renderShareCard(entry: DictionaryEntry, options: ShareCardOptions = {}): Promise<Blob> {
  const { ipaGb, exam, cefr } = options;
  const accent = useSettings.getState().accent;
  const ipa = (accent === "en-GB" && (ipaGb ?? entry.ipaGb)) || entry.ipa;
  const examSense = exam?.senses[0];
  const example = examSense?.example ? undefined : await pickExample(entry.word);
  const forms = [...new Set(entry.inflections.map((f) => f.form))].filter((form) => form !== entry.word);
  const sampleText = [
    entry.word,
    ipa,
    ...entry.summary,
    ...forms,
    ...(example ?? []),
    examSense?.tr ?? "",
    examSense?.example ?? "",
    exam?.note ?? "",
  ].join(" ");
  const card = await start(sampleText);
  const { ctx, serif, sans, ink, muted, accentColor, chipBg, chipFg, examBg, examFg } = card;
  const t = tOf(SOZLUK);

  const rows: Row[] = [{ rule: true, accent: true }, { gap: 28 }];

  let size = 144;
  ctx.font = `600 ${size}px ${serif}`;
  while (size > 76 && ctx.measureText(entry.word).width > MEASURE) {
    size -= 8;
    ctx.font = `600 ${size}px ${serif}`;
  }
  const headFont = `600 ${size}px ${serif}`;
  for (const text of wrap(ctx, entry.word, MEASURE, 2)) {
    rows.push({ text, font: headFont, color: ink, height: Math.round(size * 1.12) });
  }

  if (ipa) {
    rows.push({ gap: 10 }, { text: `/${ipa}/`, font: `400 38px ${sans}`, color: muted, height: 48 });
  }
  const pills: { text: string; fill: string; color: string }[] = [];
  const level = exam?.level ?? cefr;
  if (level) pills.push({ text: level, fill: chipBg, color: chipFg });
  if (exam) {
    pills.push({
      text: exam.papers ? `${t.examBadge} · ${t.examPapers(exam.papers)}` : t.examBadge,
      fill: examBg,
      color: examFg,
    });
  } else if (isCommon(entry.zipf)) {
    pills.push({ text: t.common, fill: chipBg, color: chipFg });
  }
  if (pills.length > 0) rows.push({ gap: 16 }, { pills, height: 46 });

  rows.push({ gap: 40 }, { rule: true }, { gap: 40 });

  const summaryTerms = entry.summary.filter(
    (term, i) => i === 0 || term.toLocaleLowerCase("tr") !== entry.word.toLocaleLowerCase("tr"),
  );
  const lead = examSense?.tr ?? summaryTerms[0];
  const rest = examSense?.tr ? summaryTerms.filter((term) => term !== examSense.tr).slice(0, 5) : summaryTerms.slice(1);
  if (lead) {
    const font = `600 62px ${serif}`;
    ctx.font = font;
    for (const text of wrap(ctx, lead, MEASURE, 2)) rows.push({ text, font, color: ink, height: 80 });
  }
  if (rest.length > 0) {
    const font = `400 40px ${serif}`;
    ctx.font = font;
    rows.push({ gap: 12 });
    for (const text of wrap(ctx, rest.join(", "), MEASURE, 2)) rows.push({ text, font, color: muted, height: 56 });
  }

  const caption = (text: string): Row[] => [
    { gap: 34 },
    { text: text.toUpperCase(), font: `600 24px ${sans}`, color: accentColor, height: 34 },
    { gap: 6 },
  ];
  const blocks: Row[][] = [];

  if (examSense?.example) {
    const block = caption(t.example);
    block.push(
      ...wrapBoldSentence(
        ctx,
        examSense.example,
        MEASURE,
        3,
        `italic 400 40px ${serif}`,
        `italic 600 40px ${serif}`,
        ink,
        accentColor,
        56,
      ),
    );
    blocks.push(block);
  } else if (example) {
    const block = caption(t.example);
    const english = `italic 400 42px ${serif}`;
    ctx.font = english;
    for (const text of wrap(ctx, example[0], MEASURE, 2)) block.push({ text, font: english, color: ink, height: 56 });
    if (example[1]) {
      const turkish = `400 34px ${serif}`;
      ctx.font = turkish;
      for (const text of wrap(ctx, example[1], MEASURE, 2)) {
        block.push({ text, font: turkish, color: muted, height: 48 });
      }
    }
    blocks.push(block);
  }

  if (exam?.pattern || (examSense && examSense.synonyms.length > 0)) {
    const font = `400 38px ${serif}`;
    ctx.font = font;
    const block: Row[] = [];
    if (exam?.pattern) {
      block.push(...caption(t.pattern), {
        text: wrap(ctx, exam.pattern, MEASURE, 1)[0] ?? exam.pattern,
        font,
        color: ink,
        height: 50,
      });
    } else if (examSense && examSense.synonyms.length > 0) {
      const text = examSense.synonyms.join(" · ");
      block.push(...caption(t.examSynonyms.replace(/:$/, "")), {
        text: wrap(ctx, text, MEASURE, 1)[0] ?? text,
        font,
        color: ink,
        height: 50,
      });
    }
    if (block.length > 0) blocks.push(block);
  }

  if (exam?.note) {
    const noteFont = `400 32px ${sans}`;
    ctx.font = noteFont;
    const noteLines = wrap(ctx, exam.note, MEASURE - 28, 2);
    blocks.push([{ gap: 28 }, { note: noteLines, font: noteFont, color: muted, lineHeight: 44, accent: accentColor }]);
  } else if (forms.length > 0) {
    const font = `400 38px ${serif}`;
    ctx.font = font;
    const line = wrap(ctx, forms.join(" · "), MEASURE, 1)[0] ?? "";
    blocks.push([...caption(t.inflections), { text: line, font, color: ink, height: 50 }]);
  }

  const heightOf = (list: Row[]) => list.reduce((sum, row) => sum + rowHeight(row), 0);
  let room = CONTENT_BOTTOM - CONTENT_TOP - heightOf(rows);
  for (const block of blocks) {
    if (heightOf(block) > room) continue;
    rows.push(...block);
    room -= heightOf(block);
  }
  const names = tOf(LANGUAGE_NAMES);
  const { known, learning } = activeMode();
  const pair = known === learning ? names[learning] : `${names[learning]} – ${names[known]}`;
  return finish(card, pair, rows);
}

export async function renderQuoteCard(quote: string, title: string, author?: string, note?: string): Promise<Blob> {
  const card = await start(`“${quote}” ${title} ${author ?? ""} ${note ?? ""}`);
  const { ctx, serif, sans, ink, muted, accentColor } = card;

  const source: Row[] = [];
  if (note?.trim()) {
    const noteFont = `400 32px ${sans}`;
    ctx.font = noteFont;
    const noteLines = wrap(ctx, note.trim(), MEASURE - 28, 2);
    source.push({ gap: 36 }, { note: noteLines, font: noteFont, color: muted, lineHeight: 44, accent: accentColor });
  }
  source.push({ gap: 52 }, { rule: true }, { gap: 44 });
  const titleFont = `600 42px ${serif}`;
  ctx.font = titleFont;
  for (const text of wrap(ctx, title, MEASURE, 2)) source.push({ text, font: titleFont, color: ink, height: 56 });
  if (author) {
    const font = `italic 400 38px ${serif}`;
    ctx.font = font;
    source.push({ text: wrap(ctx, author, MEASURE, 1)[0] ?? author, font, color: muted, height: 52 });
  }

  const markRow: Row[] = [{ text: "“", font: `600 120px ${serif}`, color: accentColor, height: 76 }, { gap: 8 }];
  const reserved = [...markRow, ...source].reduce((sum, row) => sum + rowHeight(row), 0);
  const room = CONTENT_BOTTOM - CONTENT_TOP - reserved;
  let size = 68;
  let lines: string[] = [];
  for (; size >= 38; size -= 4) {
    ctx.font = `400 ${size}px ${serif}`;
    lines = wrap(ctx, quote.trim(), MEASURE, Math.max(1, Math.floor(room / Math.round(size * 1.42))));
    if (!lines.at(-1)?.endsWith("…")) break;
  }
  size = Math.max(size, 38);
  const font = `400 ${size}px ${serif}`;
  const quoteRows: Row[] = lines.map((line) => ({
    text: line,
    font,
    color: ink,
    height: Math.round(size * 1.42),
  }));
  return finish(card, tOf(SOZLUK).quote, [...markRow, ...quoteRows, ...source]);
}

export async function renderChartCard(word: string, chart: Chart, mode: ChartMode): Promise<Blob> {
  const sample = [
    word,
    ...chart.senses.flatMap((s) => [s.pos, s.meaning, s.example, s.exampleTr, ...s.synonyms]),
    ...chart.collocations,
    ...chart.family,
    ...chart.notes,
  ].join(" ");
  const card = await start(sample);
  const { ctx, serif, sans, ink, muted, accentColor, examBg, examFg } = card;
  const ai = tOf(AI);

  const rows: Row[] = [{ rule: true, accent: true }, { gap: 22 }];
  let size = 104;
  ctx.font = `600 ${size}px ${serif}`;
  while (size > 60 && ctx.measureText(word).width > MEASURE) {
    size -= 6;
    ctx.font = `600 ${size}px ${serif}`;
  }
  for (const text of wrap(ctx, word, MEASURE, 2)) {
    rows.push({ text, font: `600 ${size}px ${serif}`, color: ink, height: Math.round(size * 1.12) });
  }
  if (mode === "sinav") {
    rows.push({ gap: 12 }, { pills: [{ text: "YDT/YDS", fill: examBg, color: examFg }], height: 42 });
  }
  rows.push({ gap: 28 }, { rule: true }, { gap: 28 });

  const heightOf = (list: Row[]) => list.reduce((sum, row) => sum + rowHeight(row), 0);
  let room = CONTENT_BOTTOM - CONTENT_TOP - heightOf(rows);

  for (const [idx, sense] of chart.senses.slice(0, 3).entries()) {
    const block: Row[] = [];
    if (idx > 0) block.push({ gap: 24 });
    const meaningFont = `600 38px ${serif}`;
    const posFont = `600 24px ${sans}`;
    ctx.font = meaningFont;
    const headLines = wrap(ctx, `${idx + 1}. ${sense.meaning}`, MEASURE, 2);
    for (const [li, line] of headLines.entries()) {
      if (li === 0 && sense.pos) {
        block.push({
          spans: [
            { text: `${line}  `, font: meaningFont, color: ink },
            { text: sense.pos.toUpperCase(), font: posFont, color: accentColor },
          ],
          height: 50,
        });
      } else {
        block.push({ text: line, font: meaningFont, color: ink, height: 50 });
      }
    }
    const exFont = `italic 400 32px ${serif}`;
    ctx.font = exFont;
    for (const line of wrap(ctx, sense.example, MEASURE, 2)) {
      block.push({ text: line, font: exFont, color: muted, height: 44 });
    }
    if (sense.synonyms.length > 0) {
      const synFont = `400 28px ${sans}`;
      ctx.font = synFont;
      const synText = `${ai.synonyms}: ${sense.synonyms.slice(0, 4).join(" · ")}`;
      block.push({ text: wrap(ctx, synText, MEASURE, 1)[0] ?? synText, font: synFont, color: muted, height: 38 });
    }
    if (heightOf(block) > room) break;
    rows.push(...block);
    room -= heightOf(block);
  }

  const extras: { label: string; text: string }[] = [];
  if (chart.collocations.length > 0)
    extras.push({ label: ai.patterns, text: chart.collocations.slice(0, 4).join(" · ") });
  if (chart.family.length > 0) extras.push({ label: ai.family, text: chart.family.slice(0, 4).join(" · ") });
  if (chart.notes[0]) extras.push({ label: mode === "sinav" ? ai.examNotes : ai.notes, text: chart.notes[0] });

  if (extras.length > 0 && room > 110) {
    rows.push({ gap: 28 }, { rule: true }, { gap: 24 });
    room -= 54;
    for (const item of extras) {
      const labelRow: Row = {
        text: item.label.toUpperCase(),
        font: `600 22px ${sans}`,
        color: accentColor,
        height: 30,
      };
      const bodyFont = `400 30px ${serif}`;
      ctx.font = bodyFont;
      const bodyRows: Row[] = wrap(ctx, item.text, MEASURE, 2).map((text) => ({
        text,
        font: bodyFont,
        color: ink,
        height: 40,
      }));
      const block = [labelRow, ...bodyRows, { gap: 14 } as Row];
      if (heightOf(block) > room) continue;
      rows.push(...block);
      room -= heightOf(block);
    }
  }

  const label = mode === "sinav" ? `${ai.title} · YDT/YDS` : ai.title;
  return finish(card, label, rows);
}

interface Card {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  serif: string;
  sans: string;
  ink: string;
  muted: string;
  accentColor: string;
  chipBg: string;
  chipFg: string;
  examBg: string;
  examFg: string;
}

async function start(text: string): Promise<Card> {
  const serif = token("--font-serif") || "serif";
  const faces = [`400 1em ${serif}`, `600 1em ${serif}`, `italic 400 1em ${serif}`, `italic 600 1em ${serif}`];
  await Promise.all(faces.map((face) => document.fonts.load(face, text))).catch(() => undefined);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d unavailable");
  ctx.fillStyle = token("--print-paper") || "#fff8f1";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.textBaseline = "middle";
  return {
    canvas,
    ctx,
    serif,
    sans: token("--font-sans") || "sans-serif",
    ink: token("--print-ink") || "#201a17",
    muted: token("--print-ink-muted") || "#53433e",
    accentColor: token("--print-accent") || "#904a2e",
    chipBg: "#efe5dc",
    chipFg: "#53433e",
    examBg: "#f6dfd5",
    examFg: "#7d381e",
  };
}

async function loadIcon(): Promise<HTMLImageElement | undefined> {
  const image = new Image();
  image.src = ICON;
  return image.decode().then(
    () => image,
    () => undefined,
  );
}

async function finish({ canvas, ctx, sans, muted, accentColor }: Card, label: string, rows: Row[]): Promise<Blob> {
  const icon = await loadIcon();
  const ruleColor = token("--print-rule") || "#d8c2bb";

  ctx.strokeStyle = ruleColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(FRAME, FRAME, WIDTH - 2 * FRAME, HEIGHT - 2 * FRAME, 24);
  ctx.stroke();

  const labelFont = `600 ${LABEL_SIZE}px ${sans}`;
  ctx.font = labelFont;
  ctx.fillStyle = accentColor;
  ctx.fillText(label, MARGIN, MARGIN + LABEL_SIZE / 2);
  ctx.textAlign = "right";
  ctx.fillStyle = muted;
  ctx.font = `500 ${LABEL_SIZE}px ${sans}`;
  ctx.fillText(SITE, WIDTH - MARGIN, HEIGHT - MARGIN - LABEL_SIZE / 2);
  ctx.textAlign = "left";

  const height = rows.reduce((sum, row) => sum + rowHeight(row), 0);
  let y = CONTENT_TOP + Math.max(0, (CONTENT_BOTTOM - CONTENT_TOP - height) * 0.42);

  for (const row of rows) {
    if ("text" in row) {
      ctx.font = row.font;
      ctx.fillStyle = row.color;
      ctx.fillText(row.text, row.x ?? MARGIN, y + row.height / 2);
    } else if ("spans" in row) {
      let x = row.x ?? MARGIN;
      for (const span of row.spans) {
        ctx.font = span.font;
        ctx.fillStyle = span.color;
        ctx.fillText(span.text, x, y + row.height / 2);
        x += ctx.measureText(span.text).width;
      }
    } else if ("pills" in row) {
      let x = MARGIN;
      const pillFont = `600 24px ${sans}`;
      ctx.font = pillFont;
      for (const pill of row.pills) {
        const padX = 18;
        const w = ctx.measureText(pill.text).width + padX * 2;
        const h = 42;
        ctx.fillStyle = pill.fill;
        ctx.beginPath();
        ctx.roundRect(x, y + (row.height - h) / 2, w, h, 12);
        ctx.fill();
        ctx.fillStyle = pill.color;
        ctx.fillText(pill.text, x + padX, y + row.height / 2);
        x += w + 12;
      }
    } else if ("note" in row) {
      const totalH = row.note.length * row.lineHeight + 12;
      ctx.fillStyle = row.accent;
      ctx.fillRect(MARGIN, y + 4, 5, totalH - 8);
      ctx.font = row.font;
      ctx.fillStyle = row.color;
      row.note.forEach((line, idx) => {
        ctx.fillText(line, MARGIN + 22, y + 8 + idx * row.lineHeight + row.lineHeight / 2);
      });
    } else if ("rule" in row) {
      ctx.fillStyle = row.accent ? accentColor : ruleColor;
      ctx.fillRect(MARGIN, y, row.accent ? 68 : MEASURE, row.accent ? 4 : RULE_WIDTH);
    }
    y += rowHeight(row);
  }

  const footY = HEIGHT - MARGIN - LABEL_SIZE / 2;
  let nameX = MARGIN;
  if (icon) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(MARGIN, footY - ICON_SIZE / 2, ICON_SIZE, ICON_SIZE, ICON_SIZE * 0.22);
    ctx.clip();
    ctx.drawImage(icon, MARGIN, footY - ICON_SIZE / 2, ICON_SIZE, ICON_SIZE);
    ctx.restore();
    nameX += ICON_SIZE + 14;
  }
  ctx.font = `500 ${LABEL_SIZE}px ${sans}`;
  ctx.fillStyle = muted;
  ctx.fillText(NAME, nameX, footY);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))), "image/png"),
  );
}
