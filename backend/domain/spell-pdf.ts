import { SPELL_RANK_MAX } from "./character";
import { LibrarySpellInput } from "./spells";

/**
 * Reading spells out of a rulebook PDF.
 *
 * Pure functions over the text a PDF reader hands back, so the same code runs
 * in the browser (where the import happens: the PDF never leaves the GM's
 * machine) and in tests. Two steps:
 *
 *   1. `linesFromPages` turns positioned text runs into lines in reading order:
 *      running headers and footers dropped, two-column pages read left column
 *      then right, rotated and tiny decorative text ignored.
 *   2. `spellsFromLines` finds the spells. It is built for the way Dragonbane
 *      books set a spell — a name heading, then `Rank:`, `Prerequisite:`,
 *      `Requirement:`, `Casting Time:`, `Range:` and `Duration:` lines, then
 *      the description — with each chapter's big heading naming the school,
 *      and magic tricks as paragraphs led by a bold name under a "Magic
 *      Tricks" heading. Anything it misreads, the GM fixes in the preview.
 */

export interface PdfTextItem {
  str: string;
  /** Left edge and baseline, in PDF units from the bottom-left corner. */
  x: number;
  y: number;
  width: number;
  /** Font size, in PDF units. */
  size: number;
  /** The PDF's own name for the font: only compared, never shown. */
  font: string;
  /** Rotated text (spine labels, diagrams) is never part of a spell. */
  rotated: boolean;
}

export interface PdfPageText {
  width: number;
  height: number;
  items: PdfTextItem[];
}

export interface PdfLine {
  text: string;
  size: number;
  page: number;
  col: 0 | 1;
  y: number;
  /** Runs of one font, in order — how a bold lead-in is told apart. */
  segments: { text: string; font: string }[];
}

export interface ParsedSpell extends LibrarySpellInput {
  /** The chapter heading it was found under, as the PDF writes it. */
  sourceSchool: string;
  /** 1-based page it starts on, for the preview. */
  page: number;
}

/** Top and bottom bands where running headers and page numbers sit. */
const BOTTOM_MARGIN = 0.055;
const TOP_MARGIN = 0.95;

/** Decorative glyphs (private-use icons, box bullets) that sit beside labels. */
const DECORATION = /[\uE000-\uF8FF\u25A0-\u25FF\u2600-\u27BF\u2022\u2023\u2043\u2219]/g;

/* ------------------------------------------------------------------ *
 * 1. Lines
 * ------------------------------------------------------------------ */

export function linesFromPages(pages: readonly PdfPageText[]): PdfLine[] {
  const lines: PdfLine[] = [];
  pages.forEach((page, index) => {
    const mid = page.width / 2;
    const items = page.items
      .map((it) => ({ ...it, str: it.str.replace(DECORATION, "") }))
      .filter(
        (it) =>
          it.str.trim() !== "" &&
          !it.rotated &&
          it.size >= 1 &&
          it.y >= page.height * BOTTOM_MARGIN &&
          it.y <= page.height * TOP_MARGIN,
      )
      .sort((a, b) => b.y - a.y || a.x - b.x);

    // Rows by baseline, then split where a wide gap (a column gutter) parts
    // the row: a two-column page yields two lines, a one-column page one.
    const rows: (typeof items)[] = [];
    for (const it of items) {
      // The smaller size sets the tolerance: a big heading must not pull in
      // a line of the other column that merely sits near its baseline.
      const row = rows.find((r) => Math.abs(r[0]!.y - it.y) <= Math.min(r[0]!.size, it.size) * 0.45);
      if (row) row.push(it);
      else rows.push([it]);
    }

    const pageLines: PdfLine[] = [];
    for (const row of rows) {
      row.sort((a, b) => a.x - b.x);
      let chunk: typeof row = [];
      const flush = () => {
        if (chunk.length === 0) return;
        pageLines.push(lineOf(chunk, index + 1, chunk[0]!.x < mid ? 0 : 1));
        chunk = [];
      };
      for (const it of row) {
        const prev = chunk[chunk.length - 1];
        // A run that ends left of the centre line and one that starts right of
        // it, more than a word-space apart, are in different columns.
        const gap = prev ? it.x - (prev.x + prev.width) : 0;
        const crossesMiddle =
          prev && prev.x + prev.width <= mid + 1 && it.x >= mid - 1 && gap > Math.max(prev.size, it.size) * 0.5;
        // A heading and body text side by side are never one line.
        const sizesClash =
          prev && gap > Math.min(prev.size, it.size) * 0.5 && Math.max(prev.size, it.size) > Math.min(prev.size, it.size) * 1.6;
        if (prev && (crossesMiddle || sizesClash || gap > page.width * 0.12)) flush();
        chunk.push(it);
      }
      flush();
    }
    pageLines.sort((a, b) => a.col - b.col || b.y - a.y);
    lines.push(...pageLines);
  });
  return lines;
}

function lineOf(chunk: PdfTextItem[], page: number, col: 0 | 1): PdfLine {
  const segments: { text: string; font: string }[] = [];
  let text = "";
  chunk.forEach((it, i) => {
    const prev = chunk[i - 1];
    const gap = prev ? it.x - (prev.x + prev.width) : 0;
    const space = prev && gap > it.size * 0.15 && !text.endsWith(" ") ? " " : "";
    const piece = space + it.str;
    text += piece;
    const last = segments[segments.length - 1];
    if (last && last.font === it.font) last.text += piece;
    else segments.push({ text: piece, font: it.font });
  });
  return {
    text: text.replace(/\s+/g, " ").trim(),
    size: Math.max(...chunk.map((it) => it.size)),
    page,
    col,
    y: chunk[0]!.y,
    segments,
  };
}

/* ------------------------------------------------------------------ *
 * 2. Spells
 * ------------------------------------------------------------------ */

type Field = "prerequisite" | "requirement" | "castingTime" | "range" | "duration";

const RANK_LABEL = /^rank\s*:\s*(.*)$/i;
const FIELD_LABELS: { key: Field; pattern: RegExp }[] = [
  { key: "prerequisite", pattern: /^prerequisites?\s*:\s*(.*)$/i },
  { key: "requirement", pattern: /^requirements?\s*:\s*(.*)$/i },
  { key: "castingTime", pattern: /^casting\s*time\s*:\s*(.*)$/i },
  { key: "range", pattern: /^range\s*:\s*(.*)$/i },
  { key: "duration", pattern: /^duration\s*:\s*(.*)$/i },
];
const RANK_HEADING = /^rank\s*\d+$/i;
const TRICKS_HEADING = /^magic\s+tricks$/i;
/** Big headings that are not a school's chapter. */
const NOT_A_SCHOOL = /^(spells?|magic tricks|tricks|contents|preface|introduction|index|credits)$/i;

interface Draft {
  name: string;
  rank: number;
  school: string;
  page: number;
  fields: Record<Field, string>;
  parts: { text: string; paragraph: boolean }[];
  lastField: Field | null;
  phase: "stats" | "description";
  lastLine: PdfLine | null;
}

/** The size most of the text is set in. */
function bodySize(lines: readonly PdfLine[]): number {
  const chars = new Map<number, number>();
  for (const l of lines) {
    const size = Math.round(l.size * 2) / 2;
    chars.set(size, (chars.get(size) ?? 0) + l.text.length);
  }
  return [...chars.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
}

const SMALL_WORDS = new Set(["of", "the", "and", "a", "an", "in", "on", "to", "or", "for", "from", "with"]);

/** "GENERAL MAGIC" → "General Magic"; anything not all capitals is left alone. */
export function titleCase(text: string): string {
  if (text !== text.toUpperCase() || !/[A-Z]/.test(text)) return text;
  return text
    .toLowerCase()
    .split(" ")
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/** Lines of running text back into prose: a word split by a line-end
 *  hyphen is rejoined, and a wide gap starts a new paragraph. */
function joinProse(parts: readonly { text: string; paragraph: boolean }[]): string {
  let out = "";
  for (const { text, paragraph } of parts) {
    if (out === "") out = text;
    else if (paragraph) out += `\n${text}`;
    else if (/[a-z]-$/.test(out) && /^[a-z]/.test(text)) out = out.slice(0, -1) + text;
    else out += ` ${text}`;
  }
  return out.trim();
}

export function spellsFromLines(lines: readonly PdfLine[]): ParsedSpell[] {
  const body = bodySize(lines);
  const lineGap = body * 1.25;
  const isBody = (l: PdfLine) => Math.abs(l.size - body) <= body * 0.08;
  const isHeading = (l: PdfLine) => l.size > body * 1.08;
  const isChapter = (l: PdfLine) =>
    l.size >= body * 2.2 && !RANK_HEADING.test(l.text) && !NOT_A_SCHOOL.test(l.text);
  const isLabel = (l: PdfLine | undefined) =>
    !!l && (RANK_LABEL.test(l.text) || FIELD_LABELS.some((f) => f.pattern.test(l.text)));
  /** A new paragraph: a wider gap than a line break, in the same column. */
  const startsParagraph = (prev: PdfLine | null, l: PdfLine) =>
    !!prev && prev.page === l.page && prev.col === l.col && prev.y - l.y > lineGap * 1.6;

  const spells: ParsedSpell[] = [];
  let school = "";
  let current: Draft | null = null;
  /** Lines a "Magic Tricks" box took, so the spell text around it skips them. */
  const consumed = new Set<number>();

  const flush = () => {
    const done: Draft | null = current;
    current = null;
    if (!done) return;
    pushSpell(spells, {
      name: done.name,
      rank: done.rank,
      school: done.school,
      sourceSchool: done.school,
      page: done.page,
      ...done.fields,
      description: joinProse(done.parts),
    });
  };

  for (let i = 0; i < lines.length; i++) {
    if (consumed.has(i)) continue;
    const line = lines[i]!;
    const text = line.text;

    if (isChapter(line)) {
      flush();
      school = titleCase(text);
      continue;
    }
    if (isHeading(line) && RANK_HEADING.test(text)) {
      if (current?.phase === "description") flush();
      continue;
    }
    if (isHeading(line) && TRICKS_HEADING.test(text)) {
      // A box: it can sit in the middle of a spell that carries on after it,
      // so the spell being read is left open, not ended.
      const box = trickBox(lines, i, lineGap, isHeading, isBody);
      box.forEach((j) => consumed.add(j));
      for (const trick of tricksIn(box.map((j) => lines[j]!), school)) pushSpell(spells, trick);
      continue;
    }

    const rank = RANK_LABEL.exec(text);
    if (rank) {
      flush();
      const parsedRank = /trick/i.test(rank[1]!) ? 0 : Number.parseInt(rank[1]!, 10);
      current = {
        name: nameBefore(lines, i, isHeading, isChapter) || "Unnamed spell",
        rank: Number.isFinite(parsedRank) ? Math.min(Math.max(parsedRank, 0), SPELL_RANK_MAX) : 1,
        school,
        page: line.page,
        fields: { prerequisite: "", requirement: "", castingTime: "", range: "", duration: "" },
        parts: [],
        lastField: null,
        phase: "stats",
        lastLine: line,
      };
      continue;
    }
    const draft = current;
    if (!draft) continue;

    const field = FIELD_LABELS.find((f) => f.pattern.test(text));
    if (field && (draft.phase === "stats" || draft.fields[field.key] === "")) {
      draft.fields[field.key] = field.pattern.exec(text)![1]!.trim();
      draft.lastField = field.key;
      if (field.key === "duration") draft.phase = "description";
      draft.lastLine = line;
      continue;
    }

    if (draft.phase === "stats") {
      // A value that wrapped onto a second line: the stat block goes on after it.
      if (draft.lastField && isBody(line) && isLabel(lines[i + 1])) {
        draft.fields[draft.lastField] = `${draft.fields[draft.lastField]} ${text}`.trim();
        continue;
      }
      draft.phase = "description";
    }

    if (isHeading(line)) {
      // The next spell's name is picked up by its Rank line; any other
      // heading ends this spell's description.
      const nextIsSpell = lines.slice(i + 1, i + 4).some((l) => RANK_LABEL.test(l.text));
      if (!nextIsSpell) flush();
      continue;
    }
    if (!isBody(line)) continue;

    draft.parts.push({ text, paragraph: startsParagraph(draft.lastLine, line) });
    draft.lastLine = line;
  }
  flush();
  return spells;
}

/** The spell name: the heading line(s) right above its Rank line. */
function nameBefore(
  lines: readonly PdfLine[],
  rankIndex: number,
  isHeading: (l: PdfLine) => boolean,
  isChapter: (l: PdfLine) => boolean,
): string {
  const parts: string[] = [];
  for (let j = rankIndex - 1; j >= 0 && parts.length < 2; j--) {
    const l = lines[j]!;
    if (!isHeading(l) || isChapter(l) || RANK_HEADING.test(l.text) || TRICKS_HEADING.test(l.text)) break;
    parts.unshift(l.text);
  }
  return titleCase(parts.join(" ").trim());
}

/**
 * The lines of a "Magic Tricks" box, by index. Below the heading in its own
 * column until a heading or a gap wider than a blank line; and when the box
 * spans both columns, on into the right column from the heading's height —
 * but only if that column's first line there opens like a trick does, with a
 * run in another font, so a spell that merely lines up is never taken.
 */
function trickBox(
  lines: readonly PdfLine[],
  start: number,
  lineGap: number,
  isHeading: (l: PdfLine) => boolean,
  isBody: (l: PdfLine) => boolean,
): number[] {
  const head = lines[start]!;
  const taken: number[] = [];
  const run = (from: number, col: 0 | 1) => {
    let prev: PdfLine | null = null;
    for (let j = from; j < lines.length; j++) {
      const l = lines[j]!;
      if (l.page !== head.page || l.col !== col || isHeading(l)) break;
      if (prev && prev.y - l.y > lineGap * 2.4) break;
      if (!isBody(l)) break;
      taken.push(j);
      prev = l;
    }
  };
  run(start + 1, head.col);
  if (head.col === 0 && taken.length > 0) {
    const first = lines[taken[0]!]!;
    const k = lines.findIndex(
      (l) =>
        l.page === head.page &&
        l.col === 1 &&
        l.y <= head.y + lineGap * 0.5 &&
        l.y >= head.y - lineGap * 2.5,
    );
    const opener = k >= 0 ? lines[k]! : null;
    const leadsLikeATrick =
      opener !== null &&
      isBody(opener) &&
      opener.segments.length > 1 &&
      opener.segments[0]!.font === first.segments[0]!.font &&
      opener.segments[0]!.font !== first.segments[first.segments.length - 1]!.font;
    if (leadsLikeATrick) run(k, 1);
  }
  return taken;
}

/** Tricks are paragraphs led by a name in another font (bold): "NAME: what
 *  it does." Without a font change, each paragraph's opening words up to the
 *  first colon or full stop are taken as the name. */
function tricksIn(boxLines: readonly PdfLine[], school: string): ParsedSpell[] {
  if (boxLines.length === 0) return [];
  const chars = new Map<string, number>();
  for (const l of boxLines) for (const s of l.segments) chars.set(s.font, (chars.get(s.font) ?? 0) + s.text.length);
  const bodyFont = [...chars.entries()].sort((a, b) => b[1] - a[1])[0]![0];

  const tricks: { name: string; parts: { text: string; paragraph: boolean }[]; page: number }[] = [];
  for (const l of boxLines) {
    const lead: string[] = [];
    for (const s of l.segments) {
      if (s.font === bodyFont) break;
      lead.push(s.text);
    }
    const leadText = lead.join("").trim();
    if (leadText !== "" && leadText.length <= 60) {
      const name = leadText.replace(/[\s:.–—-]+$/, "");
      const rest = l.text.slice(l.text.indexOf(leadText) + leadText.length).replace(/^[\s:.–—-]+/, "");
      tricks.push({ name, parts: rest ? [{ text: rest, paragraph: false }] : [], page: l.page });
    } else if (tricks.length > 0) {
      tricks[tricks.length - 1]!.parts.push({ text: l.text, paragraph: false });
    }
  }

  if (tricks.length === 0) {
    // No bold lead-ins to go by: one trick per line that opens "Name: …".
    for (const l of boxLines) {
      const m = /^([^:.]{2,40})[:.]\s*(.*)$/.exec(l.text);
      if (m) tricks.push({ name: m[1]!.trim(), parts: [{ text: m[2]!, paragraph: false }], page: l.page });
      else if (tricks.length > 0) tricks[tricks.length - 1]!.parts.push({ text: l.text, paragraph: false });
    }
  }

  return tricks.map((t) => ({
    name: titleCase(t.name),
    rank: 0,
    school,
    sourceSchool: school,
    page: t.page,
    prerequisite: "",
    requirement: "",
    castingTime: "",
    range: "",
    duration: "",
    description: joinProse(t.parts),
  }));
}

/** Keep a spell only if it validates; the first of two with one name and
 *  school wins. Over-long text is cut to fit rather than dropped. */
function pushSpell(spells: ParsedSpell[], spell: ParsedSpell) {
  const fitted = {
    ...spell,
    name: spell.name.slice(0, 80),
    school: spell.school.slice(0, 40),
    prerequisite: spell.prerequisite.slice(0, 160),
    requirement: spell.requirement.slice(0, 120),
    castingTime: spell.castingTime.slice(0, 60),
    range: spell.range.slice(0, 60),
    duration: spell.duration.slice(0, 60),
    description: spell.description.slice(0, 10000),
  };
  if (!LibrarySpellInput.safeParse(fitted).success) return;
  const key = `${fitted.school.toLowerCase()}::${fitted.name.toLowerCase()}`;
  if (spells.some((s) => `${s.school.toLowerCase()}::${s.name.toLowerCase()}` === key)) return;
  spells.push(fitted);
}

/** A text run as PDF.js reports it (`page.getTextContent().items`), in the
 *  shape the parser reads. Marked-content entries without text give null. */
export function toPdfTextItem(item: {
  str?: string;
  transform?: number[];
  width?: number;
  fontName?: string;
}): PdfTextItem | null {
  if (typeof item.str !== "string" || !item.transform) return null;
  const [a = 0, b = 0, c = 0, d = 0, x = 0, y = 0] = item.transform;
  return {
    str: item.str,
    x,
    y,
    width: item.width ?? 0,
    size: Math.hypot(c, d),
    font: item.fontName ?? "",
    rotated: Math.abs(b) > 0.01 || Math.abs(c) > 0.01 || a < 0,
  };
}

/** Lines → spells, in one call. */
export function spellsFromPdfText(pages: readonly PdfPageText[]): ParsedSpell[] {
  return spellsFromLines(linesFromPages(pages));
}
