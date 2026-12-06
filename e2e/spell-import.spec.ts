import { readFile } from "node:fs/promises";

import { test, expect, type Browser, type Page } from "@playwright/test";
import { PDFDocument, type PDFFont, type PDFPage, StandardFonts } from "pdf-lib";

/**
 * Spell import and export. Asked for: "create a import export reading the pdf
 * and csv". The PDF here is made up on the spot, laid out like a Dragonbane
 * spell chapter: two columns, a chapter heading naming the school, spells
 * with their stat lines, and a "Magic Tricks" box with bold names.
 */
const ACCOUNTS: Record<string, { email: string; password: string }> = {
  Ravna: { email: "ravna@ravenholt.example", password: "brass-lantern-4821" },
  Kova: { email: "kova@ravenholt.example", password: "iron-lantern-9037" },
};

async function signIn(browser: Browser, who: string): Promise<Page> {
  const a = ACCOUNTS[who]!;
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await page.goto("/signin");
  await page.locator("#email").fill(a.email);
  await page.locator("#password").fill(a.password);
  await page.getByText(/first time signing in/i).click();
  await page.locator("#confirmPassword").fill(a.password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/c\//);
  return page;
}

async function testBook(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const page = doc.addPage([600, 800]);
  const at = (p: PDFPage, text: string, x: number, y: number, size = 10, font: PDFFont = regular) =>
    p.drawText(text, { x, y, size, font });

  at(page, "TESTING ARTS", 60, 720, 30);
  at(page, "GLIMMER", 60, 660, 12, bold);
  at(page, "Rank: 1", 60, 646);
  at(page, "Prerequisite: Any school of magic", 60, 634);
  at(page, "Requirement: Word", 60, 622);
  at(page, "Casting Time: Action", 60, 610);
  at(page, "Range: 10 meters", 60, 598);
  at(page, "Duration: Instant", 60, 586);
  at(page, "A small light floats above your hand.", 60, 574);
  at(page, "WARD", 60, 540, 12, bold);
  at(page, "Rank: 2", 60, 526);
  at(page, "Prerequisite: GLIMMER", 60, 514);
  at(page, "Requirement: Gesture", 60, 502);
  at(page, "Casting Time: Reaction", 60, 490);
  at(page, "Range: Touch", 60, 478);
  at(page, "Duration: Stretch", 60, 466);
  at(page, "Blocks the next attack against you.", 60, 454);

  at(page, "MAGIC TRICKS", 320, 660, 12, bold);
  at(page, "SPARK:", 320, 646, 10, bold);
  at(page, "A tiny harmless spark.", 320 + bold.widthOfTextAtSize("SPARK:", 10) + 3, 646);
  at(page, "PUFF:", 320, 622, 10, bold);
  at(page, "A puff of air that cools soup.", 320 + bold.widthOfTextAtSize("PUFF:", 10) + 3, 622);

  at(page, "Page footer", 60, 20, 7);
  return Buffer.from(await doc.save());
}

const importer = (page: Page) =>
  page.locator("section").filter({ has: page.getByRole("heading", { name: "Import from a PDF or CSV" }) });

test.describe("spell import and export", () => {
  test("a GM imports a PDF and a CSV, re-imports without doubling, and exports", async ({ browser }) => {
    const school = `Pdf School ${Date.now().toString().slice(-5)}`;
    const gm = await signIn(browser, "Ravna");
    await gm.goto("/spells");
    const box = importer(gm);
    const pdf = await testBook();

    // The PDF is read in the browser and previewed.
    await box.getByLabel("PDF or CSV file").setInputFiles({
      name: "test-book.pdf",
      mimeType: "application/pdf",
      buffer: pdf,
    });
    await expect(box.getByText(/Found 4 in test-book\.pdf/)).toBeVisible({ timeout: 30_000 });
    await expect(box.getByText("2 spells and 2 magic tricks", { exact: false })).toBeVisible();
    const target = box.getByLabel("School in Arca for Testing Arts");
    await expect(target).toHaveValue("Testing Arts");
    await target.fill(school);

    await box.getByRole("button", { name: "Import 4 spells" }).click();
    await expect(box.getByRole("status")).toContainText("Imported: 4 new, 0 updated, 1 new school");

    const section = gm.locator("section").filter({ has: gm.getByRole("heading", { name: school, level: 2 }) });
    await expect(section.getByRole("heading", { name: "Glimmer" })).toBeVisible();
    await expect(section.getByRole("heading", { name: "Puff" })).toBeVisible();
    const ward = section.getByRole("listitem").filter({ has: gm.getByRole("heading", { name: "Ward" }) });
    await expect(ward).toContainText("Prerequisite:");
    await expect(ward).toContainText("Reaction");
    await expect(ward).toContainText("Blocks the next attack against you.");

    // The same book again updates, never doubles.
    await box.getByLabel("PDF or CSV file").setInputFiles({
      name: "test-book.pdf",
      mimeType: "application/pdf",
      buffer: pdf,
    });
    await box.getByLabel("School in Arca for Testing Arts").fill(school);
    await box.getByRole("button", { name: "Import 4 spells" }).click();
    await expect(box.getByRole("status")).toContainText("Imported: 0 new, 4 updated");

    // A CSV, the way a spreadsheet saves one.
    await box.getByLabel("PDF or CSV file").setInputFiles({
      name: "extra.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(`Name,School,Rank,Casting time,Description\r\nHush,${school},3,Action,"Silence, for a moment."\r\n`),
    });
    await expect(box.getByText(/Found 1 in extra\.csv/)).toBeVisible();
    await box.getByRole("button", { name: "Import 1 spell" }).click();
    await expect(box.getByRole("status")).toContainText("Imported: 1 new");
    await expect(section.locator("p", { hasText: "Silence, for a moment." })).toBeVisible();

    // Export: a CSV of the whole library, the same columns Import reads.
    const [download] = await Promise.all([
      gm.waitForEvent("download"),
      gm.getByRole("link", { name: "Export CSV" }).click(),
    ]);
    const csv = await readFile(await download.path(), "utf8");
    expect(csv.split(/\r?\n/)[0]).toContain("Name,School,Rank,Prerequisite,Requirement,Casting time,Range,Duration,Description");
    expect(csv).toContain(`Hush,${school},3,`);
    expect(csv).toContain('"Silence, for a moment."');

    // A player can read the library but not export it.
    const kova = await signIn(browser, "Kova");
    // Navigated, not fetched: the session cookie is Secure, which a browser
    // sends to localhost but Playwright's request client does not.
    expect((await kova.goto("/spells/export"))?.status()).toBe(403);
    await kova.goto("/spells");
    await expect(kova.getByRole("heading", { name: "Import from a PDF or CSV" })).toHaveCount(0);

    await kova.context().close();
    await gm.context().close();
  });
});
