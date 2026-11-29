import { execFileSync } from "node:child_process";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Principal } from "@backend/domain/view";
import { PermissionError } from "@backend/lib/permissions";

import { fixtureRepository, resetFixtureStore } from "./fixture-repository";
import { NotFoundError, type ArcaRepository } from "./repository";
import {
  GM_EMAIL,
  GM_ID,
  KOVA_EMAIL,
  KOVA_ID,
  MILO_EMAIL,
  MILO_ID,
  PARTY_WAGON_ID,
  SEED_COMMENTS,
  SEED_ITEMS,
} from "./seed-data";

/**
 * Comments belong to ONE item. They used to belong to the container, so every
 * item in the wagon showed the same thread. Run against the fixture store and,
 * when a throwaway database is named, against real Postgres.
 */

const person = (userId: string, email: string, name: string, role: Principal["role"]) =>
  ({ userId: userId as Principal["userId"], displayName: name, email, role }) satisfies Principal;
const gm = person(GM_ID, GM_EMAIL, "Ravna", "gm");
const kova = person(KOVA_ID, KOVA_EMAIL, "Kova", "player");
const milo = person(MILO_ID, MILO_EMAIL, "Milo", "player");

const wagonItems = SEED_ITEMS.filter((i) => i.containerId === PARTY_WAGON_ID);
const ROPE = wagonItems[0]!.id;
const OTHER = wagonItems[1]!.id;
const SEED_ROOT = SEED_COMMENTS.find((c) => c.parentId === null)!.id;
const notInWagon = SEED_ITEMS.find((i) => i.containerId !== PARTY_WAGON_ID)!.id;

function commentClaims(repo: () => ArcaRepository) {
  it("shows the seeded thread on its item only", async () => {
    expect(await repo().listComments(milo, PARTY_WAGON_ID, ROPE)).toHaveLength(2);
    expect(await repo().listComments(milo, PARTY_WAGON_ID, OTHER)).toHaveLength(0);
  });

  it("keeps a new comment on the item it was posted to", async () => {
    await repo().createComment(kova, {
      containerId: PARTY_WAGON_ID as never,
      itemId: OTHER,
      content: "This one is cracked.",
      parentId: null,
    });
    const other = await repo().listComments(kova, PARTY_WAGON_ID, OTHER);
    expect(other.map((c) => c.content)).toEqual(["This one is cracked."]);
    expect(other[0]?.itemId).toBe(OTHER);
    expect(await repo().listComments(kova, PARTY_WAGON_ID, ROPE)).toHaveLength(2);
  });

  it("will not read or post a thread through a container the item is not in", async () => {
    expect(await repo().listComments(milo, PARTY_WAGON_ID, notInWagon)).toEqual([]);
    await expect(
      repo().createComment(milo, {
        containerId: PARTY_WAGON_ID as never,
        itemId: notInWagon,
        content: "sneaky",
        parentId: null,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("turns a reply to another item's comment into a top-level comment", async () => {
    const posted = await repo().createComment(kova, {
      containerId: PARTY_WAGON_ID as never,
      itemId: OTHER,
      content: "reply?",
      parentId: SEED_ROOT,
    });
    expect(posted.parentId).toBeNull();
  });

  it("lets the author delete their comment, and takes its replies with it", async () => {
    await repo().deleteComment(milo, SEED_ROOT);
    expect(await repo().listComments(milo, PARTY_WAGON_ID, ROPE)).toHaveLength(0);
  });

  it("refuses anyone else, but lets the GM", async () => {
    await expect(repo().deleteComment(kova, SEED_ROOT)).rejects.toBeInstanceOf(PermissionError);
    await repo().deleteComment(gm, SEED_ROOT);
    expect(await repo().listComments(gm, PARTY_WAGON_ID, ROPE)).toHaveLength(0);
  });

  it("says so when the comment is already gone", async () => {
    await repo().deleteComment(gm, SEED_ROOT);
    await expect(repo().deleteComment(gm, SEED_ROOT)).rejects.toBeInstanceOf(NotFoundError);
  });
}

describe("item comments (fixtures)", () => {
  beforeEach(() => resetFixtureStore());
  commentClaims(() => fixtureRepository);
});

// Same opt-in and loopback guard as catalog.postgres.test.ts: every test
// reseeds, which deletes the campaign.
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

describe.skipIf(!enabled)("item comments (Postgres)", () => {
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
  beforeEach(() => {
    execFileSync("npx", ["tsx", "backend/db/seed.ts"], {
      env: { ...process.env, DATABASE_URL: TEST_URL },
      stdio: "pipe",
      shell: true,
    });
  });

  commentClaims(() => repo);
});
