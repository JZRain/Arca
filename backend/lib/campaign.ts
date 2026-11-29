/**
 * Which campaign a piece of work belongs to.
 *
 * A deployment can hold many campaigns; each person works in one at a time,
 * chosen with the campaign menu. Rather than thread a campaign id through every
 * repository signature (and every query inside them), the repository runs each
 * call inside the caller's campaign — see `scopedRepository` in
 * `backend/db/index.ts` — and anything that needs the id asks this module.
 *
 * Outside any campaign scope (seeding, sign-up, scripts) the answer is the
 * deployment's default campaign, which is what every call meant before there
 * was more than one.
 */
import { AsyncLocalStorage } from "node:async_hooks";

import { CAMPAIGN_ID } from "@backend/db/seed-data";

interface CampaignScope {
  campaignId: string;
}

// One instance per process, even if this module is evaluated more than once
// (Next can load server modules into separate bundles).
const KEY = Symbol.for("arca.campaign.scope");
const scope: AsyncLocalStorage<CampaignScope> = ((
  globalThis as unknown as Record<symbol, AsyncLocalStorage<CampaignScope> | undefined>
)[KEY] ??= new AsyncLocalStorage<CampaignScope>());

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The CONFIGURED default: `ARCA_CAMPAIGN_ID`, or the seeded campaign. This is
 * only the fallback. A GM can make any campaign the default from its settings
 * (`campaigns.is_default`), and that choice wins; ask the repository's
 * `defaultCampaign()` for the live answer. This sync version remains for the
 * places that only need a stand-in: seeding, scripts, the fixture world's
 * first campaign.
 */
export function defaultCampaignId(): string {
  return fallbackDefaultIds()[0]!;
}

/**
 * The stand-ins for the default when no campaign is marked as it, best first:
 * `ARCA_CAMPAIGN_ID` (when it is a uuid at all), then the seeded campaign.
 * Each one counts only if that campaign still exists, which the repository
 * checks. A deleted demo campaign therefore just stops being a candidate.
 */
export function fallbackDefaultIds(): string[] {
  const configured = process.env.ARCA_CAMPAIGN_ID?.trim();
  return configured && UUID.test(configured) && configured !== CAMPAIGN_ID
    ? [configured, CAMPAIGN_ID]
    : [CAMPAIGN_ID];
}

/** The campaign the current work belongs to. */
export function campaignId(): string {
  return scope.getStore()?.campaignId ?? defaultCampaignId();
}

/** The campaign this work was explicitly scoped to, or `undefined` outside any
 *  scope. Sign-up asks this before falling back to the live default. */
export function scopedCampaignId(): string | undefined {
  return scope.getStore()?.campaignId;
}

/** Run `work` inside a campaign: every `campaignId()` it reaches, however
 *  deep and however many awaits later, answers `id`. */
export function inCampaign<T>(id: string, work: () => T): T {
  return scope.run({ campaignId: id }, work);
}

/** The campaign a principal is working in — what actions use for the live
 *  channel, which is per campaign. */
export function campaignOf(principal: { campaignId?: string }): string {
  return principal.campaignId ?? defaultCampaignId();
}
