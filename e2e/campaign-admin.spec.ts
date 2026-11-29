import { test, expect, type Browser, type Page } from "@playwright/test";

/**
 * Campaign settings: the default campaign, and deleting one.
 *
 * Asked for: "add a feature to make a campaign the default and remove the
 * demo/seeded campaigns and characters, and add a delete campaign feature".
 * The suite shares one server, so the default is put back before the test
 * ends — later specs sign people up and expect the seeded campaign.
 */
const ACCOUNTS: Record<string, { email: string; password: string }> = {
  Ravna: { email: "ravna@ravenholt.example", password: "brass-lantern-4821" },
  Kova: { email: "kova@ravenholt.example", password: "iron-lantern-9037" },
};
const HOME = "Ravenholt Westmarch";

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

const menu = (page: Page) =>
  page.getByRole("navigation", { name: "Containers" }).filter({ visible: true });

async function openCampaignMenu(page: Page) {
  await menu(page).locator("summary", { hasText: /./ }).first().click();
}

async function switchTo(page: Page, campaign: string) {
  const target = menu(page).getByRole("button", { name: new RegExp(campaign) });
  if (!(await target.isVisible())) await openCampaignMenu(page);
  await target.click();
  await page.waitForURL(/\/c\//);
}

async function startCampaign(page: Page, name: string) {
  await page.goto("/campaigns/new");
  await page.getByLabel(/campaign name/i).fill(name);
  await page.getByRole("button", { name: /start campaign/i }).click();
  await page.waitForURL(/\/c\//);
}

const settings = (page: Page) => page.locator("#campaign-settings");

test.describe("campaign settings", () => {
  test("the default's GM moves it, and a campaign is deleted only by its exact name", async ({
    browser,
  }) => {
    const name = `Ashen Reach ${Date.now().toString().slice(-5)}`;
    const gm = await signIn(browser, "Ravna");

    // The seeded campaign is the default, and cannot be deleted while it is.
    await gm.goto("/members#campaign-settings");
    await expect(settings(gm).getByText(`${HOME} is the default.`)).toBeVisible();
    await settings(gm).getByText("Delete this campaign").click();
    await expect(settings(gm).getByText(/cannot be deleted/)).toBeVisible();
    await expect(settings(gm).getByLabel(/to confirm/)).toHaveCount(0);

    // A new campaign, made the default.
    await startCampaign(gm, name);
    await gm.goto("/members#campaign-settings");
    await expect(settings(gm).getByText(`New sign-ups join ${HOME}.`)).toBeVisible();
    await settings(gm).getByRole("button", { name: `Make ${name} the default` }).click();
    await gm.waitForURL(/default=1/);
    await expect(settings(gm).getByRole("alert")).toContainText("now the default campaign");
    await openCampaignMenu(gm);
    await expect(menu(gm).getByRole("button", { name: new RegExp(name) })).toContainText(
      "(default)",
    );
    await gm.keyboard.press("Escape");

    // Back to the seeded campaign as the default, for the specs after this one.
    await switchTo(gm, HOME);
    await gm.goto("/members#campaign-settings");
    await settings(gm).getByRole("button", { name: `Make ${HOME} the default` }).click();
    await gm.waitForURL(/default=1/);

    // Delete the new one: a near miss deletes nothing, the exact name does.
    await switchTo(gm, name);
    await gm.goto("/members#campaign-settings");
    await settings(gm).getByText("Delete this campaign").click();
    await settings(gm).getByLabel(/to confirm/).fill(name.toLowerCase());
    await settings(gm).getByRole("button", { name: `Delete ${name} forever` }).click();
    await gm.waitForURL(/error=delete-name/);
    await expect(settings(gm).getByRole("alert")).toContainText("nothing was deleted");

    await settings(gm).getByLabel(/to confirm/).fill(name);
    await settings(gm).getByRole("button", { name: `Delete ${name} forever` }).click();
    await gm.waitForURL(/\/c\//);
    await expect(menu(gm).getByRole("heading", { name: HOME })).toBeVisible();
    await openCampaignMenu(gm);
    await expect(menu(gm).getByRole("button", { name: new RegExp(name) })).toHaveCount(0);

    await gm.context().close();
  });

  test("another campaign's GM cannot take the default", async ({ browser }) => {
    const name = `Misty Vale ${Date.now().toString().slice(-5)}`;
    const kova = await signIn(browser, "Kova");
    await startCampaign(kova, name);

    await kova.goto("/members#campaign-settings");
    await expect(
      settings(kova).getByText(`Only a GM of ${HOME} can move the default away from it.`),
    ).toBeVisible();
    await expect(settings(kova).getByRole("button", { name: /the default/ })).toHaveCount(0);

    // Her own campaign is hers to delete.
    await settings(kova).getByText("Delete this campaign").click();
    await settings(kova).getByLabel(/to confirm/).fill(name);
    await settings(kova).getByRole("button", { name: `Delete ${name} forever` }).click();
    await kova.waitForURL(/\/c\//);
    await expect(menu(kova).getByRole("heading", { name: HOME })).toBeVisible();

    await kova.context().close();
  });
});
