import { test, expect, type Browser, type Page } from "@playwright/test";

import { KOVA_CONTAINER_ID } from "../backend/db/seed-data";

/**
 * The spell library. Asked for: "build the spell library ... as well as the
 * new magic schools". The GM fills it in (a form, or a pasted list); the
 * table reads it; a magician adds from it on their sheet, and a school the GM
 * adds is a magic skill on every sheet.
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

const SCHOOL = `Test School ${Date.now().toString().slice(-5)}`;

test.describe("spell library", () => {
  test("the GM fills it in; a player reads it and adds a spell to their sheet", async ({
    browser,
  }) => {
    const gm = await signIn(browser, "Ravna");
    await gm.goto("/spells");
    await expect(gm.getByRole("heading", { name: "Spell library", level: 1 })).toBeVisible();

    // A new school.
    await gm.getByLabel("School name").fill(SCHOOL);
    await gm.getByRole("button", { name: "Add school" }).click();
    await gm.waitForURL(/done=school/);
    await expect(gm.getByRole("heading", { name: SCHOOL, level: 2 })).toBeVisible();

    // One spell by the form.
    const add = gm.locator("form").filter({ has: gm.getByRole("heading", { name: "Add a spell" }) });
    await add.getByLabel("Name").fill("Spark");
    await add.getByLabel("Rank").selectOption("0");
    await add.getByLabel("School").selectOption(SCHOOL);
    await add.getByLabel("Description").fill("A small light.");
    await add.getByRole("button", { name: "Add spell" }).click();
    await gm.waitForURL(/done=spell/);

    // Several by import: a bad line imports nothing and says which.
    const importBox = gm.getByLabel("Spells to import");
    await importBox.fill(`Ward | ${SCHOOL} | 1 | | | 10 m | | Shields.\nBad | | 9`);
    await gm.getByRole("button", { name: "Import" }).click();
    await gm.waitForURL(/error=import/);
    await expect(gm.locator("main p[role=alert]")).toContainText("line 2");
    await gm.getByLabel("Spells to import").fill(`Ward | ${SCHOOL} | 1 | | | 10 m | | Shields.`);
    await gm.getByRole("button", { name: "Import" }).click();
    await gm.waitForURL(/imported=1/);

    const school = gm.locator("section").filter({ has: gm.getByRole("heading", { name: SCHOOL }) });
    await expect(school.getByRole("heading", { name: "Spark" })).toBeVisible();
    await expect(school.getByRole("heading", { name: "Ward" })).toBeVisible();
    await expect(school.getByText("10 m")).toBeVisible();

    // A player reads it, and cannot change it.
    const kova = await signIn(browser, "Kova");
    await kova.goto("/spells");
    await expect(kova.getByText("Read only")).toBeVisible();
    await expect(kova.getByText("Shields.")).toBeVisible();
    await expect(kova.getByRole("button", { name: "Add spell" })).toHaveCount(0);

    // The new school is a magic skill on her sheet; trained, it opens spells.
    await kova.goto(`/character/${KOVA_CONTAINER_ID}`);
    const skill = kova.locator("li").filter({ hasText: SCHOOL }).first().locator('input[type="checkbox"]').first();
    await expect(skill).toBeVisible();
    await Promise.all([
      kova.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/character/")),
      skill.check(),
    ]);

    await kova.goto(`/character/${KOVA_CONTAINER_ID}?tab=spells`);
    await kova.getByLabel("Add from the spell library").selectOption({ label: "Ward (rank 1)" });
    await Promise.all([
      kova.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/character/")),
      kova.getByRole("button", { name: "Add to sheet" }).click(),
    ]);
    await kova.reload();
    await expect(kova.getByText("Ward", { exact: true }).first()).toBeVisible();
    await expect(kova.getByText("Range: 10 m")).toBeVisible();

    await kova.context().close();
    await gm.context().close();
  });
});
