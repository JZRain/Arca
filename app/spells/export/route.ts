import { repository } from "@backend/db";
import { spellsToCsv } from "@backend/domain/spell-csv";
import { currentPrincipal } from "@backend/lib/session";

/**
 * The spell library as a CSV download — GM only, for a backup or to edit in
 * a spreadsheet and import again. Never cached: it is the campaign's own text.
 */
export async function GET(): Promise<Response> {
  const principal = await currentPrincipal();
  if (!principal) return new Response("Sign in first.", { status: 401 });
  if (principal.role !== "gm") {
    return new Response("Only the GM can export the spell library.", { status: 403 });
  }
  const spells = await repository().listLibrarySpells(principal);
  const slug = (principal.campaignName ?? "campaign")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return new Response(spellsToCsv(spells), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug || "campaign"}-spells.csv"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
