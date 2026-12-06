"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { repository } from "@backend/db";
import { ConflictError, NotFoundError } from "@backend/db/repository";
import { z } from "zod";

import {
  IMPORT_BATCH,
  LibrarySpellInput,
  MagicSchoolName,
  UpdateLibrarySpellInput,
  parseSpellImport,
} from "@backend/domain/spells";
import { PermissionError } from "@backend/lib/permissions";
import { requirePrincipal } from "@backend/lib/session";

/**
 * The spell library's forms. Plain POSTs that report back to /spells by a
 * code in the query string — never by echoing text, so a crafted link cannot
 * put words on the page.
 */
const AT = "/spells";

function text(raw: FormDataEntryValue | null): string {
  return typeof raw === "string" ? raw : "";
}

function spellFields(formData: FormData) {
  return {
    name: text(formData.get("name")),
    school: text(formData.get("school")),
    rank: text(formData.get("rank")),
    prerequisite: text(formData.get("prerequisite")),
    requirement: text(formData.get("requirement")),
    castingTime: text(formData.get("castingTime")),
    range: text(formData.get("range")),
    duration: text(formData.get("duration")),
    description: text(formData.get("description")),
  };
}

/** Run a library write; the GM-only and gone-already cases become codes. */
async function write(work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (error instanceof PermissionError) redirect(`${AT}?error=forbidden`);
    if (error instanceof NotFoundError) redirect(`${AT}?error=gone`);
    if (error instanceof ConflictError) redirect(`${AT}?error=school-taken`);
    throw error;
  }
  revalidatePath("/", "layout");
}

export async function addMagicSchoolAction(formData: FormData): Promise<void> {
  const principal = await requirePrincipal();
  const parsed = MagicSchoolName.safeParse(text(formData.get("name")));
  if (!parsed.success) redirect(`${AT}?error=school-name`);
  await write(() => repository().addMagicSchool(principal, parsed.data));
  redirect(`${AT}?done=school`);
}

export async function removeMagicSchoolAction(formData: FormData): Promise<void> {
  const principal = await requirePrincipal();
  await write(() => repository().removeMagicSchool(principal, text(formData.get("name"))));
  redirect(`${AT}?done=school-removed`);
}

export async function createLibrarySpellAction(formData: FormData): Promise<void> {
  const principal = await requirePrincipal();
  const parsed = LibrarySpellInput.safeParse(spellFields(formData));
  if (!parsed.success) redirect(`${AT}?error=spell`);
  await write(() => repository().createLibrarySpells(principal, [parsed.data]));
  redirect(`${AT}?done=spell`);
}

export async function updateLibrarySpellAction(formData: FormData): Promise<void> {
  const principal = await requirePrincipal();
  const parsed = UpdateLibrarySpellInput.safeParse({
    id: text(formData.get("id")),
    ...spellFields(formData),
  });
  if (!parsed.success) redirect(`${AT}?error=spell`);
  await write(() => repository().updateLibrarySpell(principal, parsed.data));
  redirect(`${AT}?done=saved`);
}

export async function deleteLibrarySpellAction(formData: FormData): Promise<void> {
  const principal = await requirePrincipal();
  await write(() => repository().deleteLibrarySpell(principal, text(formData.get("id"))));
  redirect(`${AT}?done=deleted`);
}

/** All or nothing: one unreadable line imports nothing, and says which. */
export async function importLibrarySpellsAction(formData: FormData): Promise<void> {
  const principal = await requirePrincipal();
  const { spells, errors } = parseSpellImport(text(formData.get("spells")));
  if (errors.length > 0) {
    const lines = errors
      .map((e) => /^Line (\d+)/.exec(e)?.[1])
      .filter(Boolean)
      .slice(0, 20)
      .join(",");
    redirect(`${AT}?error=import${lines ? `&lines=${lines}` : ""}`);
  }
  if (spells.length === 0) redirect(`${AT}?error=import-empty`);
  await write(() =>
    repository().importLibrary(principal, { schools: spells.map((s) => s.school), spells }),
  );
  redirect(`${AT}?imported=${spells.length}`);
}

const ImportBatch = z.object({
  schools: z.array(MagicSchoolName).max(100),
  spells: z.array(LibrarySpellInput).min(1).max(IMPORT_BATCH),
});

export type ImportBatchResult =
  | { ok: true; added: number; updated: number; schoolsAdded: number }
  | { ok: false; error: string };

/**
 * One batch from the browser importer (PDF or CSV). The file is read in the
 * GM's browser — a rulebook PDF is far bigger than a request may be, and it
 * never needs to leave their machine — and the spells it found arrive here
 * in batches, each validated again in full.
 */
export async function importSpellBatchAction(input: unknown): Promise<ImportBatchResult> {
  const principal = await requirePrincipal();
  const parsed = ImportBatch.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Those spells could not be read." };
  }
  try {
    const outcome = await repository().importLibrary(principal, parsed.data);
    revalidatePath("/", "layout");
    return { ok: true, ...outcome };
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, error: error.message };
    throw error;
  }
}
