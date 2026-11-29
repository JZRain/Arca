import { test, expect, type Browser, type Page } from "@playwright/test";

import { PARTY_WAGON_ID, SEED_ITEMS } from "../backend/db/seed-data";

/**
 * Comments belong to one item. Asked for: "comments appear on any item in a
 * container? When its supposed to be just the specific item ... And there's
 * no way to delete comments."
 */
const ACCOUNTS: Record<string, { email: string; password: string }> = {
  Kova: { email: "kova@ravenholt.example", password: "iron-lantern-9037" },
  Milo: { email: "milo@ravenholt.example", password: "clay-lantern-5518" },
};

async function signIn(browser: Browser, who: string): Promise<Page> {
  const a = ACCOUNTS[who]!;
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await page.goto("/signin");
  await page.locator("#email").fill(a.email);
  await page.locator("#password").fill(a.password);
  await page.getByText(/first time signing in/i).click();
  await page.locator("#confirmPassword").fill(a.password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/c\//);
  return page;
}

const wagonItems = SEED_ITEMS.filter((i) => i.containerId === PARTY_WAGON_ID);
const ROPE = wagonItems[0]!.id;
const OTHER = wagonItems[1]!.id;
const SEEDED = "Cut 2 m off the rope for the barrow.";

const openItem = async (page: Page, itemId: string) => {
  await page.goto(`/c/${PARTY_WAGON_ID}?item=${itemId}`);
  const detail = page.getByRole("dialog", { name: "Item detail" });
  await expect(detail).toBeVisible();
  return detail;
};

test.describe("item comments", () => {
  test("each item has its own thread, and its author can delete a comment", async ({ browser }) => {
    const milo = await signIn(browser, "Milo");

    // The seeded thread is on the rope, and only there.
    expect(await (await openItem(milo, ROPE)).getByText(SEEDED).count()).toBe(1);
    let other = await openItem(milo, OTHER);
    await expect(other.getByText(SEEDED)).toHaveCount(0);
    await expect(other.getByText("Nothing said about this yet.")).toBeVisible();

    // A new comment stays on the item it was written on.
    const note = `Strap is loose ${Date.now()}`;
    await other.getByLabel("Write a comment").fill(note);
    await other.getByRole("button", { name: "Post" }).click();
    await expect(other.getByText(note)).toBeVisible();
    await expect((await openItem(milo, ROPE)).getByText(note)).toHaveCount(0);

    // Someone else sees it but cannot delete it.
    const kova = await signIn(browser, "Kova");
    const kovasView = await openItem(kova, OTHER);
    await expect(kovasView.getByText(note)).toBeVisible();
    await expect(kovasView.getByRole("button", { name: "Delete comment" })).toHaveCount(0);

    // Its author can, after one confirmation.
    other = await openItem(milo, OTHER);
    await other.getByRole("button", { name: "Delete comment" }).click();
    await other.getByRole("button", { name: "Yes, delete" }).click();
    await expect(other.getByText(note)).toHaveCount(0);
    await expect(other.getByText("Nothing said about this yet.")).toBeVisible();
  });
});
