import { execFileSync } from "node:child_process";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Principal } from "@backend/domain/view";
import { inCampaign } from "@backend/lib/campaign";
import { PermissionError } from "@backend/lib/permissions";

import { fixtureRepository, resetFixtureStore } from "./fixture-repository";
import type { ArcaRepository } from "./repository";
import {
  CAMPAIGN_ID,
  CAMPAIGN_NAME,
  GM_EMAIL,
  GM_ID,
  KOVA_EMAIL,
  KOVA_ID,
  MILO_EMAIL,
  MILO_ID,
} from "./seed-data";

/**
 * The default campaign and deleting a campaign. Asked for: "make a campaign
 * the default and remove the demo/seeded campaigns and characters, and add a
 * delete campaign feature". Run against the fixture store and, when a
 * throwaway database is named, against real Postgres.
 */

const seat = (
  userId: string,
  email: string,
  name: string,
  role: Principal["role"],
  campaignId: string,
): Principal => ({
  userId: userId as Principal["userId"],
  displayName: name,
  email,
  role,
  campaignId,
});
const ravna = seat(GM_ID, GM_EMAIL, "Ravna", "gm", CAMPAIGN_ID);
const kova = seat(KOVA_ID, KOVA_EMAIL, "Kova", "player", CAMPAIGN_ID);
const milo = seat(MILO_ID, MILO_EMAIL, "Milo", "player", CAMPAIGN_ID);

const names = async (repo: ArcaRepository, userId: string) =>
  (await repo.membershipsOf(userId)).map((m) => m.campaignName).sort();

function campaignAdminClaims(repo: () => ArcaRepository) {
  /** `who` starts a campaign and is its GM there. */
  async function start(who: Principal, name: string) {
    const made = await repo().createCampaign(who, { name });
    return { ...who, role: "gm" as const, campaignId: made.campaignId, campaignName: name };
  }

  it("starts with the seeded campaign as the default", async () => {
    expect(await repo().defaultCampaign()).toEqual({
      campaignId: CAMPAIGN_ID,
      campaignName: CAMPAIGN_NAME,
    });
    const [home] = await repo().membershipsOf(KOVA_ID);
    expect(home?.isDefault).toBe(true);
  });

  it("lets the default's GM move it, and sends sign-ups to the new default", async () => {
    const ashen = await start(ravna, "Ashen Reach");
    expect(await repo().setDefaultCampaign(ashen)).toEqual({ ok: true });
    expect((await repo().defaultCampaign())?.campaignId).toBe(ashen.campaignId);

    const ravnasSeats = await repo().membershipsOf(GM_ID);
    expect(ravnasSeats.filter((s) => s.isDefault).map((s) => s.campaignName)).toEqual([
      "Ashen Reach",
    ]);

    const wren = await repo().registerMember({
      displayName: "Wren",
      email: "wren@example.test",
      password: "a-long-enough-pass-1",
    });
    expect(await names(repo(), wren!.userId)).toEqual(["Ashen Reach"]);
  });

  it("will not let another campaign's GM pull the default away", async () => {
    const vale = await start(kova, "Misty Vale");
    expect(await repo().setDefaultCampaign(vale)).toEqual({
      ok: false,
      reason: "held-elsewhere",
      holder: CAMPAIGN_NAME,
    });
    expect((await repo().defaultCampaign())?.campaignId).toBe(CAMPAIGN_ID);
  });

  it("refuses a player", async () => {
    await expect(repo().setDefaultCampaign(kova)).rejects.toBeInstanceOf(PermissionError);
    await expect(repo().deleteCampaign(kova, CAMPAIGN_NAME)).rejects.toBeInstanceOf(
      PermissionError,
    );
  });

  it("never deletes the default campaign", async () => {
    expect(await repo().deleteCampaign(ravna, CAMPAIGN_NAME)).toEqual({
      ok: false,
      reason: "is-default",
    });
    expect(await repo().defaultCampaign()).not.toBeNull();
  });

  it("deletes nothing unless the name is typed exactly", async () => {
    const vale = await start(kova, "Misty Vale");
    expect(await repo().deleteCampaign(vale, "misty vale")).toEqual({
      ok: false,
      reason: "name-mismatch",
    });
    expect(await names(repo(), KOVA_ID)).toContain("Misty Vale");
  });

  it("deletes a campaign, its seats and the accounts left with nowhere to sit", async () => {
    const vale = await start(kova, "Misty Vale");
    // Someone only at this table, and someone who also sits at the seeded one.
    const wren = await inCampaign(vale.campaignId, () =>
      repo().addMember(vale, { displayName: "Wren", email: "wren@example.test", role: "player" }),
    );
    await inCampaign(vale.campaignId, () =>
      repo().addMember(vale, { displayName: "Milo", email: MILO_EMAIL, role: "player" }),
    );
    // A player of it cannot delete it.
    const miloThere = { ...milo, campaignId: vale.campaignId };
    await expect(repo().deleteCampaign(miloThere, "Misty Vale")).rejects.toBeInstanceOf(
      PermissionError,
    );

    expect(await repo().deleteCampaign(vale, "  Misty Vale ")).toEqual({
      ok: true,
      campaignName: "Misty Vale",
    });

    expect(await names(repo(), KOVA_ID)).toEqual([CAMPAIGN_NAME]);
    expect(await names(repo(), MILO_ID)).toEqual([CAMPAIGN_NAME]);
    // Wren's account went with it, so the address is free to sign up again.
    expect(await repo().membershipsOf(wren!.userId)).toEqual([]);
    const again = await repo().registerMember({
      displayName: "Wren",
      email: "wren@example.test",
      password: "a-long-enough-pass-1",
    });
    expect(again).not.toBeNull();
  });

  it("removes the demo campaign once another campaign is the default", async () => {
    const ashen = await start(ravna, "Ashen Reach");
    await repo().setDefaultCampaign(ashen);

    expect(await repo().deleteCampaign(ravna, CAMPAIGN_NAME)).toEqual({
      ok: true,
      campaignName: CAMPAIGN_NAME,
    });

    // Ravna keeps her account (she sits at Ashen Reach); the demo players had
    // no other table, so theirs are gone.
    expect(await names(repo(), GM_ID)).toEqual(["Ashen Reach"]);
    expect(await repo().membershipsOf(KOVA_ID)).toEqual([]);
    expect(await repo().membershipsOf(MILO_ID)).toEqual([]);
    expect((await repo().defaultCampaign())?.campaignId).toBe(ashen.campaignId);
  });
}

describe("default and deleted campaigns (fixtures)", () => {
  beforeEach(() => resetFixtureStore());
  campaignAdminClaims(() => fixtureRepository);
});

// Same opt-in and loopback guard as catalog.postgres.test.ts: every test
// deletes campaigns.
const TEST_URL = process.env.ARCA_TEST_DATABASE_URL;
const enabled = (() => {
  if (!TEST_URL) return false;
  try {
    const url = new URL(TEST_URL);
    return ["localhost", "127.0.0.1", "::1"].includes(url.hostname) && url.pathname.endsWith("_test");
  } catch {
    return false;
  }
})();

describe.skipIf(!enabled)("default and deleted campaigns (Postgres)", () => {
  let repo: ArcaRepository;
  let rawSql: typeof import("./client").rawSql;

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_URL;
    ({ postgresRepository: repo } = await import("./postgres-repository"));
    ({ rawSql } = await import("./client"));
  });
  afterAll(async () => {
    await rawSql?.().end();
  });
  beforeEach(async () => {
    // Campaigns other tests started would otherwise outlive the reseed.
    await rawSql()`delete from campaigns where id <> ${CAMPAIGN_ID}`;
    execFileSync("npx", ["tsx", "backend/db/seed.ts"], {
      env: { ...process.env, DATABASE_URL: TEST_URL },
      stdio: "pipe",
      shell: true,
    });
  });

  campaignAdminClaims(() => repo);
});
