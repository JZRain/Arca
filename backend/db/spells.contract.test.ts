import { execFileSync } from "node:child_process";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Principal } from "@backend/domain/view";
import type { LibrarySpellInput } from "@backend/domain/spells";
import { inCampaign } from "@backend/lib/campaign";
import { PermissionError } from "@backend/lib/permissions";

import { fixtureRepository, resetFixtureStore } from "./fixture-repository";
import { ConflictError, NotFoundError, type ArcaRepository } from "./repository";
import { CAMPAIGN_ID, GM_EMAIL, GM_ID, KOVA_EMAIL, KOVA_ID } from "./seed-data";

/**
 * The spell library: GM writes, table reads, one campaign at a time. Run
 * against the fixture store and, when a throwaway database is named, Postgres.
 */
const ravna: Principal = {
  userId: GM_ID as Principal["userId"],
  displayName: "Ravna",
  email: GM_EMAIL,
  role: "gm",
  campaignId: CAMPAIGN_ID,
};
const kova: Principal = {
  userId: KOVA_ID as Principal["userId"],
  displayName: "Kova",
  email: KOVA_EMAIL,
  role: "player",
  campaignId: CAMPAIGN_ID,
};

const spell = (name: string, fields: Partial<LibrarySpellInput> = {}): LibrarySpellInput => ({
  name,
  school: "",
  rank: 1,
  prerequisite: "",
  requirement: "",
  castingTime: "",
  range: "",
  duration: "",
  description: "",
  ...fields,
});

function spellClaims(repo: () => ArcaRepository) {
  // Calls run in the seeded campaign, as the app's scoped wrapper would.
  const here = <T>(work: () => Promise<T>) => inCampaign(CAMPAIGN_ID, work);

  it("starts empty: the demo ships no spell text", async () => {
    expect(await here(() => repo().listLibrarySpells(kova))).toEqual([]);
    expect(await here(() => repo().listMagicSchools(kova))).toEqual([]);
  });

  it("lets the GM add a school, once, and never a built-in one", async () => {
    await here(() => repo().addMagicSchool(ravna, "Test School"));
    expect(await here(() => repo().listMagicSchools(kova))).toEqual(["Test School"]);
    await expect(here(() => repo().addMagicSchool(ravna, "Test School"))).rejects.toBeInstanceOf(
      ConflictError,
    );
    await expect(here(() => repo().addMagicSchool(ravna, "animism"))).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it("lets the GM add, edit and delete spells, sorted by school, rank and name", async () => {
    expect(
      await here(() =>
        repo().createLibrarySpells(ravna, [
          spell("Ward", { school: "Test School", rank: 2 }),
          spell("Spark", { school: "Test School", rank: 0, description: "Light." }),
          spell("Mend"),
        ]),
      ),
    ).toBe(3);
    const listed = await here(() => repo().listLibrarySpells(kova));
    expect(listed.map((s) => s.name)).toEqual(["Mend", "Spark", "Ward"]);

    const ward = listed.find((s) => s.name === "Ward")!;
    await here(() => repo().updateLibrarySpell(ravna, { ...ward, range: "10 m" }));
    expect((await here(() => repo().listLibrarySpells(kova))).find((s) => s.id === ward.id)?.range).toBe(
      "10 m",
    );

    await here(() => repo().deleteLibrarySpell(ravna, ward.id));
    await expect(here(() => repo().deleteLibrarySpell(ravna, ward.id))).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(await here(() => repo().listLibrarySpells(kova))).toHaveLength(2);
  });

  it("refuses a player every write", async () => {
    await expect(here(() => repo().addMagicSchool(kova, "Mine"))).rejects.toBeInstanceOf(
      PermissionError,
    );
    await expect(here(() => repo().createLibrarySpells(kova, [spell("Mine")]))).rejects.toBeInstanceOf(
      PermissionError,
    );
  });

  it("keeps a school's spells when the school is removed", async () => {
    await here(() => repo().addMagicSchool(ravna, "Test School"));
    await here(() => repo().createLibrarySpells(ravna, [spell("Spark", { school: "Test School" })]));
    await here(() => repo().removeMagicSchool(ravna, "Test School"));
    expect(await here(() => repo().listMagicSchools(kova))).toEqual([]);
    expect((await here(() => repo().listLibrarySpells(kova)))[0]?.school).toBe("Test School");
  });

  it("imports many at once: adds missing schools, then updates rather than doubles", async () => {
    const first = await here(() =>
      repo().importLibrary(ravna, {
        schools: ["Test School", "Animism", ""],
        spells: [spell("Spark", { school: "Test School", rank: 0 }), spell("Mend", { rank: 6 })],
      }),
    );
    expect(first).toEqual({ added: 2, updated: 0, schoolsAdded: 1 });
    expect(await here(() => repo().listMagicSchools(kova))).toEqual(["Test School"]);

    const again = await here(() =>
      repo().importLibrary(ravna, {
        schools: ["test school"],
        spells: [spell("SPARK", { school: "Test School", rank: 0, description: "Now with text." })],
      }),
    );
    expect(again).toEqual({ added: 0, updated: 1, schoolsAdded: 0 });
    const listed = await here(() => repo().listLibrarySpells(kova));
    expect(listed).toHaveLength(2);
    expect(listed.find((s) => s.school === "Test School")?.description).toBe("Now with text.");
    expect(listed.find((s) => s.name === "Mend")?.rank).toBe(6);

    await expect(
      here(() => repo().importLibrary(kova, { schools: [], spells: [spell("Mine")] })),
    ).rejects.toBeInstanceOf(PermissionError);
  });

  it("keeps one campaign's library out of another's", async () => {
    await here(() => repo().createLibrarySpells(ravna, [spell("Home spell")]));
    const other = await repo().createCampaign(ravna, { name: "Elsewhere" });
    const there = { ...ravna, campaignId: other.campaignId };
    expect(await inCampaign(other.campaignId, () => repo().listLibrarySpells(there))).toEqual([]);
  });
}

describe("spell library (fixtures)", () => {
  beforeEach(() => resetFixtureStore());
  spellClaims(() => fixtureRepository);
});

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

describe.skipIf(!enabled)("spell library (Postgres)", () => {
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
    await rawSql()`delete from campaigns where id <> ${CAMPAIGN_ID}`;
    execFileSync("npx", ["tsx", "backend/db/seed.ts"], {
      env: { ...process.env, DATABASE_URL: TEST_URL },
      stdio: "pipe",
      shell: true,
    });
  });

  spellClaims(() => repo);
});
