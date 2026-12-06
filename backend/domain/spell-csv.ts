import { IMPORT_LIMIT, type LibrarySpell, LibrarySpellInput } from "./spells";

/**
 * The spell library as CSV — what Export downloads and Import reads back,
 * and what a spreadsheet makes. One row per spell, with a header row naming
 * the columns; the header is matched loosely ("Casting time", "casting_time"
 * and "castingTime" are one column) so a hand-made sheet works too.
 */

export const CSV_COLUMNS = [
  { key: "name", header: "Name" },
  { key: "school", header: "School" },
  { key: "rank", header: "Rank" },
  { key: "prerequisite", header: "Prerequisite" },
  { key: "requirement", header: "Requirement" },
  { key: "castingTime", header: "Casting time" },
  { key: "range", header: "Range" },
  { key: "duration", header: "Duration" },
  { key: "description", header: "Description" },
] as const;

type Column = (typeof CSV_COLUMNS)[number]["key"];

/** RFC 4180: commas, double quotes doubled inside quoted fields, and line
 *  breaks inside quotes are part of the field. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === "") {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

const normalise = (header: string) => header.toLowerCase().replace(/[^a-z]/g, "");
const HEADER_KEYS: Record<string, Column> = Object.fromEntries(
  CSV_COLUMNS.map((c) => [normalise(c.header), c.key]),
);
HEADER_KEYS.castingtime = "castingTime";
HEADER_KEYS.spell = "name";
HEADER_KEYS.prerequisites = "prerequisite";

/** Undo the export's guard against spreadsheet formulas (see `cell`). */
function unguard(value: string): string {
  return /^'[=+\-@]/.test(value) ? value.slice(1) : value;
}

/**
 * Read spells from CSV. The first row is the header and must name a Name
 * column; unknown columns are ignored. Every bad row is reported by its line
 * number in the sheet, and nothing is lost quietly.
 */
export function spellsFromCsv(text: string): { spells: LibrarySpellInput[]; errors: string[] } {
  const rows = parseCsv(text);
  if (rows.length === 0) return { spells: [], errors: ["The file is empty."] };

  const columns = rows[0]!.map((h) => HEADER_KEYS[normalise(h)]);
  if (!columns.includes("name")) {
    return { spells: [], errors: ['The first row must be a header with a "Name" column.'] };
  }

  const spells: LibrarySpellInput[] = [];
  const errors: string[] = [];
  rows.slice(1).forEach((cells, index) => {
    const record: Partial<Record<Column, string>> = {};
    columns.forEach((key, i) => {
      if (key) record[key] = unguard(cells[i] ?? "");
    });
    const parsed = LibrarySpellInput.safeParse({
      name: record.name ?? "",
      school: record.school ?? "",
      rank: record.rank?.trim() ? record.rank : 1,
      prerequisite: record.prerequisite ?? "",
      requirement: record.requirement ?? "",
      castingTime: record.castingTime ?? "",
      range: record.range ?? "",
      duration: record.duration ?? "",
      description: record.description ?? "",
    });
    if (parsed.success) spells.push(parsed.data);
    else errors.push(`Row ${index + 2}: ${parsed.error.issues[0]?.message ?? "not a spell"}`);
  });

  if (spells.length > IMPORT_LIMIT) {
    return { spells: [], errors: [`Import at most ${IMPORT_LIMIT} spells at a time.`] };
  }
  return { spells, errors };
}

/**
 * One CSV cell. Quoted when it must be; and a value a spreadsheet would run
 * as a formula (=, +, -, @) gets a leading apostrophe, which Import removes.
 */
function cell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The library as CSV, with a byte-order mark so Excel reads it as UTF-8. */
export function spellsToCsv(spells: readonly LibrarySpell[]): string {
  const lines = [
    CSV_COLUMNS.map((c) => c.header).join(","),
    ...spells.map((s) => CSV_COLUMNS.map((c) => cell(s[c.key])).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
