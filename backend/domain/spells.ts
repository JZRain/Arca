import { z } from "zod";

import { SKILLS, SPELL_RANK_MAX } from "./character";

/**
 * The campaign's spell library: schools of magic and the spells in them,
 * written by the GM and read by everyone at the table.
 *
 * The text lives in the campaign's database and nowhere else — never in this
 * repository — so whatever a table copies in from its own books stays with
 * that table. Players add a spell from here onto their sheet, where it becomes
 * an ordinary sheet spell (`Spell` in `character.ts`) they can prepare and cast.
 */

/** The schools every Dragonbane character sheet already has as skills. */
export const BUILT_IN_SCHOOLS: readonly string[] = SKILLS.filter((s) => s.kind === "magic").map(
  (s) => s.name,
);

/** General magic: spells any magician can learn, whatever their school. */
export const GENERAL_SCHOOL_LABEL = "General magic";

export const MagicSchoolName = z
  .string()
  .trim()
  .min(1, "A school needs a name.")
  .max(40, "Keep the school's name under 40 characters.");

export const LibrarySpellInput = z.object({
  name: z.string().trim().min(1, "A spell needs a name.").max(80, "Keep the name under 80 characters."),
  /** Empty for general magic. */
  school: z.string().trim().max(40),
  /** 0 is a magic trick. */
  rank: z.coerce
    .number()
    .int()
    .min(0, `Rank is 0 to ${SPELL_RANK_MAX}.`)
    .max(SPELL_RANK_MAX, `Rank is 0 to ${SPELL_RANK_MAX}.`),
  /** Spells to know first, as the book words it ("ALARM or PROTECTOR"). */
  prerequisite: z.string().trim().max(160).default(""),
  requirement: z.string().trim().max(120),
  castingTime: z.string().trim().max(60),
  range: z.string().trim().max(60),
  duration: z.string().trim().max(60),
  description: z.string().trim().max(10000, "Keep the description under 10,000 characters."),
});
export type LibrarySpellInput = z.infer<typeof LibrarySpellInput>;

export const LibrarySpell = LibrarySpellInput.extend({ id: z.string() });
export type LibrarySpell = z.infer<typeof LibrarySpell>;

export const UpdateLibrarySpellInput = LibrarySpellInput.extend({
  id: z.string().uuid("That spell does not exist."),
});
export type UpdateLibrarySpellInput = z.infer<typeof UpdateLibrarySpellInput>;

/** At most this many spells in one import — a whole book's worth, with room. */
export const IMPORT_LIMIT = 500;

/** Spells per request from the browser importer: small enough that a batch
 *  of long descriptions stays well under a server action's body limit. */
export const IMPORT_BATCH = 40;

/**
 * Parse a pasted list, one spell per line, fields split by `|`:
 *
 *     Name | School | Rank | Requirement | Casting time | Range | Duration | Description
 *
 * Only the name is required; missing trailing fields are empty, a missing rank
 * is 1. Blank lines and lines starting with `#` are skipped, and so is a
 * header line whose first field is "Name". Every bad line is reported by its
 * line number rather than dropped quietly.
 */
export function parseSpellImport(text: string): {
  spells: LibrarySpellInput[];
  errors: string[];
} {
  const spells: LibrarySpellInput[] = [];
  const errors: string[] = [];
  const lines = text.split(/\r?\n/);

  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) return;
    const fields = line.split("|").map((f) => f.trim());
    if (index === 0 && fields[0]?.toLowerCase() === "name") return;

    const [name = "", school = "", rank = "", requirement = "", castingTime = "", range = "", duration = "", ...rest] =
      fields;
    // The pasted format predates prerequisites; CSV import carries them.
    const parsed = LibrarySpellInput.safeParse({
      name,
      school,
      rank: rank === "" ? 1 : rank,
      requirement,
      castingTime,
      range,
      duration,
      // A description may itself contain "|": keep everything after the 7th.
      description: rest.join(" | "),
    });
    if (parsed.success) spells.push(parsed.data);
    else errors.push(`Line ${index + 1}: ${parsed.error.issues[0]?.message ?? "not a spell"}`);
  });

  if (spells.length > IMPORT_LIMIT) {
    errors.push(`Import at most ${IMPORT_LIMIT} spells at a time.`);
    return { spells: [], errors };
  }
  return { spells, errors };
}

/** The line a sheet keeps about a spell taken from the library. */
export function sheetNotesFor(spell: LibrarySpellInput): string {
  const parts = [
    spell.prerequisite && `Prerequisite: ${spell.prerequisite}`,
    spell.requirement && `Requirement: ${spell.requirement}`,
    spell.castingTime && `Casting time: ${spell.castingTime}`,
    spell.range && `Range: ${spell.range}`,
    spell.duration && `Duration: ${spell.duration}`,
  ].filter(Boolean);
  return parts.join(" · ").slice(0, 500);
}

/** Schools in display order: the built-in three, then the campaign's own,
 *  then general magic (spells with no school). */
export function schoolOrder(custom: readonly string[]): string[] {
  return [...BUILT_IN_SCHOOLS, ...custom.filter((c) => !BUILT_IN_SCHOOLS.includes(c))];
}
