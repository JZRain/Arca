import { deleteCampaignAction, setDefaultCampaignAction } from "@backend/actions/campaigns";
import type { Member } from "@backend/db";
import { Chip } from "@frontend/components/atoms/Chip";
import { Icon } from "@frontend/components/atoms/Icon";

/**
 * The GM's settings for the campaign they are in: whether it is the
 * deployment's default, and deleting it.
 *
 * Server-rendered forms like the rest of the roster screen; the actions
 * re-check every rule, because a rendered button is not a permission. Delete
 * sits behind a `<details>` and a typed name — the one thing in Arca that
 * cannot be undone should take a deliberate second step, not a stray click.
 */
export function CampaignSettings({
  campaignName,
  isDefault,
  defaultName,
  canMoveDefault,
  members,
  containerCount,
  openDelete,
  notice,
}: {
  campaignName: string;
  /** This campaign is the live default. */
  isDefault: boolean;
  /** The current default's name, or null when there is none at all. */
  defaultName: string | null;
  /** The viewer is a GM of the current default (or there is none). */
  canMoveDefault: boolean;
  members: Member[];
  containerCount: number;
  /** Re-open the delete panel, e.g. after a mistyped name. */
  openDelete: boolean;
  /** What the last settings action said, shown here where it scrolls to. */
  notice?: { tone: "danger" | "success"; text: string };
}) {
  return (
    <section
      id="campaign-settings"
      aria-labelledby="campaign-settings-title"
      className="mt-8 flex scroll-mt-4 flex-col gap-4"
    >
      <h2 id="campaign-settings-title" className="font-serif text-lg font-bold text-text">
        Campaign settings
      </h2>

      {notice ? (
        <p
          role="alert"
          className={`flex items-start gap-2 rounded-md border p-3 text-base text-text ${
            notice.tone === "danger" ? "border-danger bg-danger-weak" : "border-border bg-success-weak"
          }`}
        >
          <Icon
            name={notice.tone === "danger" ? "alert" : "check"}
            size={14}
            className={`mt-0.5 shrink-0 ${notice.tone === "danger" ? "text-danger" : "text-success"}`}
          />
          <span>{notice.text}</span>
        </p>
      ) : null}

      <div className="rounded-md border border-border bg-surface p-4">
        <h3 className="flex items-center gap-2 text-base font-bold text-text">
          Default campaign
          {isDefault ? <Chip tone="primary">Default</Chip> : null}
        </h3>
        {isDefault ? (
          <p className="mt-1 text-sm text-muted">
            {campaignName} is the default. Anyone who signs up joins it as a player, and it opens
            first for people who are in several campaigns.
          </p>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted">
              {defaultName
                ? `New sign-ups join ${defaultName}.`
                : "There is no default campaign, so nobody can sign up."}{" "}
              Make {campaignName} the default and they join this one instead.
            </p>
            {canMoveDefault ? (
              <form action={setDefaultCampaignAction} className="mt-3">
                <button
                  type="submit"
                  className="flex h-10 items-center justify-center gap-2 rounded-md border border-border px-3 text-base text-text hover:border-primary hover:text-primary"
                >
                  <Icon name="check" size={14} />
                  Make {campaignName} the default
                </button>
              </form>
            ) : (
              <p className="mt-2 text-sm text-muted">
                Only a GM of {defaultName} can move the default away from it.
              </p>
            )}
          </>
        )}
      </div>

      <details className="group rounded-md border border-danger bg-surface p-4" open={openDelete}>
        <summary className="flex cursor-pointer list-none items-center gap-2 text-base font-bold text-danger marker:content-[''] [&::-webkit-details-marker]:hidden">
          <Icon name="alert" size={14} className="shrink-0" />
          Delete this campaign
          <Icon
            name="chevron-down"
            size={12}
            className="ml-auto shrink-0 transition-transform group-open:rotate-180"
          />
        </summary>

        {isDefault ? (
          <p className="mt-3 text-sm text-text">
            {campaignName} is the default campaign, so it cannot be deleted. Make another campaign
            the default first. Start one from the campaign menu if you need to.
          </p>
        ) : (
          <form action={deleteCampaignAction} className="mt-3 flex flex-col gap-3">
            <p className="text-sm text-text">
              This deletes <strong>{campaignName}</strong> for good: its {containerCount}{" "}
              {containerCount === 1 ? "container and everything in it" : "containers and everything in them"}, every
              character sheet, the catalogue and every comment. It cannot be undone.
            </p>
            <div>
              <p className="text-sm text-text">
                {members.length === 1 ? "1 person loses" : `${members.length} people lose`} their
                seat here. Anyone with no other campaign loses their account too.
              </p>
              <ul className="mt-1 flex flex-wrap gap-1" aria-label="People at this table">
                {members.map((m) => (
                  <li key={m.userId}>
                    <Chip tone={m.role === "gm" ? "primary" : "neutral"}>{m.displayName}</Chip>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <label htmlFor="confirmName" className="mb-1 block text-sm font-medium text-text">
                Type <strong>{campaignName}</strong> to confirm
              </label>
              <input
                id="confirmName"
                name="confirmName"
                type="text"
                required
                autoComplete="off"
                spellCheck={false}
                className="h-10 w-full rounded-md border border-border bg-surface2 px-2 text-base text-text"
              />
            </div>
            <button
              type="submit"
              className="flex h-10 items-center justify-center gap-2 rounded-md bg-danger px-3 text-base font-bold text-invert hover:opacity-90"
            >
              Delete {campaignName} forever
            </button>
          </form>
        )}
      </details>
    </section>
  );
}
