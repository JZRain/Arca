/**
 * How well the spell PDF reader does on a given book — counts only, never any
 * of the book's text:
 *
 *     npx tsx scripts/pdf-spell-stats.ts path/to/book.pdf
 *
 * For checking `backend/domain/spell-pdf.ts` against a real rulebook without
 * the rulebook's words ending up anywhere.
 */
import { readFile } from "node:fs/promises";

import { getDocumentProxy } from "unpdf";

import { type PdfPageText, spellsFromPdfText, toPdfTextItem } from "@backend/domain/spell-pdf";

async function main(): Promise<void> {
  const path = process.argv[2];
  if (!path) throw new Error("Usage: npx tsx scripts/pdf-spell-stats.ts book.pdf");
  const pdf = await getDocumentProxy(new Uint8Array(await readFile(path)));
  const pages: PdfPageText[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const { width, height } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    pages.push({
      width,
      height,
      items: content.items.flatMap((it) => {
        const item = toPdfTextItem(it as Parameters<typeof toPdfTextItem>[0]);
        return item ? [item] : [];
      }),
    });
  }

  const spells = spellsFromPdfText(pages);
  const bySchool = new Map<string, { spells: number; tricks: number }>();
  for (const s of spells) {
    const row = bySchool.get(s.school || "(general)") ?? { spells: 0, tricks: 0 };
    if (s.rank === 0) row.tricks++;
    else row.spells++;
    bySchool.set(s.school || "(general)", row);
  }
  const ranks: Record<number, number> = {};
  for (const s of spells) ranks[s.rank] = (ranks[s.rank] ?? 0) + 1;
  const real = spells.filter((s) => s.rank > 0);
  const filled = (key: "prerequisite" | "requirement" | "castingTime" | "range" | "duration" | "description") =>
    `${real.filter((s) => s[key] !== "").length}/${real.length}`;
  const lengths = spells.map((s) => s.description.length).sort((x, y) => x - y);

  console.log("total", spells.length, "spells", real.length, "tricks", spells.length - real.length);
  console.table(Object.fromEntries(bySchool));
  console.log("ranks", ranks);
  console.log("fields filled (spells):", {
    prerequisite: filled("prerequisite"),
    requirement: filled("requirement"),
    castingTime: filled("castingTime"),
    range: filled("range"),
    duration: filled("duration"),
    description: filled("description"),
  });
  console.log("unnamed", spells.filter((s) => s.name === "Unnamed spell").length);
  console.log("description length min/median/max", lengths[0], lengths[Math.floor(lengths.length / 2)], lengths[lengths.length - 1]);
  console.log("descriptions under 40 chars", spells.filter((s) => s.description.length < 40).length);
  // Signs a description ran on into the next spell or a heading.
  const swallowed = spells.filter((s) =>
    /(^|\s)(Rank|Prerequisite|Casting Time|Duration):/i.test(s.description),
  ).length;
  console.log("descriptions containing a stat label", swallowed);
  console.log("names over 40 chars", spells.filter((s) => s.name.length > 40).length);
  console.log("schools", [...new Set(spells.map((s) => s.school))].length);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
