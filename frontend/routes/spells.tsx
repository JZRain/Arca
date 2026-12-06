import type { Metadata } from "next";
import { redirect } from "next/navigation";

import {
  addMagicSchoolAction,
  createLibrarySpellAction,
  deleteLibrarySpellAction,
  importLibrarySpellsAction,
  removeMagicSchoolAction,
  updateLibrarySpellAction,
} from "@backend/actions/spells";
import { repository } from "@backend/db";
import { CAMPAIGN_NAME } from "@backend/db/seed-data";
import { SPELL_RANK_MAX } from "@backend/domain/character";
import { listDatabases } from "@backend/domain/database";
import {
  BUILT_IN_SCHOOLS,
  GENERAL_SCHOOL_LABEL,
  IMPORT_LIMIT,
  type LibrarySpell,
  schoolOrder,
} from "@backend/domain/spells";
import { canCreateItem, canWrite, creatableContainerTypes } from "@backend/lib/permissions";
import { containerPath } from "@backend/lib/paths";
import { currentPrincipal } from "@backend/lib/session";
import { Chip } from "@frontend/components/atoms/Chip";
import { Icon } from "@frontend/components/atoms/Icon";
import { SpellImporter } from "@frontend/components/organisms/SpellImporter";
import { WorkspaceShell } from "@frontend/components/organisms/WorkspaceShell";

/** Members only, and never indexed: a table's library is its own. */
export const metadata: Metadata = {
  title: "Spell library",
  robots: { index: false, follow: false },
};

/**
 * The spell library — the campaign's schools of magic and their spells.
 *
 * The GM fills it in (one at a time, or by pasting a list); everyone at the
 * table reads it, and a magician adds spells from it to their sheet on the
 * sheet's Spells tab. Each school the GM adds also appears on every
 * character sheet as a magic skill.
 */
const MESSAGES: Record<string, { tone: "danger" | "success"; text: string }> = {
  forbidden: { tone: "danger", text: "Only the GM can change the spell library." },
  gone: { tone: "danger", text: "That spell is no longer in the library." },
  "school-taken": { tone: "danger", text: "There is already a school by that name." },
  "school-name": { tone: "danger", text: "A school needs a name of up to 40 characters." },
  spell: {
    tone: "danger",
    text: `That spell was not saved: it needs a name, and a rank from 0 (magic trick) to ${SPELL_RANK_MAX}.`,
  },
  "import-empty": { tone: "danger", text: "There was nothing to import. Paste one spell per line." },
  school: { tone: "success", text: "School added. It now appears on character sheets as a magic skill." },
  "school-removed": { tone: "success", text: "School removed. Its spells are still in the library." },
  saved: { tone: "success", text: "Spell saved." },
  deleted: { tone: "success", text: "Spell deleted." },
};

const RANKS = Array.from({ length: SPELL_RANK_MAX + 1 }, (_, value) => ({
  value,
  label: value === 0 ? "Magic trick" : `Rank ${value}`,
}));

const INPUT =
  "h-10 w-full rounded-md border border-border bg-surface2 px-2 text-base text-text placeholder:text-faint";
const LABEL = "mb-1 block text-sm font-medium text-text";

export default async function SpellsPage({
  searchParams,
}: {
  searchParams: Promise<{
    nav?: string;
    rail?: string;
    error?: string;
    done?: string;
    imported?: string;
    lines?: string;
  }>;
}) {
  const principal = await currentPrincipal();
  if (!principal) redirect("/signin");

  const sp = await searchParams;
  const repo = repository();
  const [containers, databases, schools, spells] = await Promise.all([
    repo.listContainers(principal),
    listDatabases(repo, principal),
    repo.listMagicSchools(principal),
    repo.listLibrarySpells(principal),
  ]);

  const railCollapsed = sp.rail === "0";
  const writable = containers.find((c) => canWrite(principal, c));
  const shell = {
    principal,
    containers,
    databases,
    campaignName: principal.campaignName ?? CAMPAIGN_NAME,
    newContainerHref:
      writable && creatableContainerTypes(principal).length > 0
        ? `${containerPath(writable)}?dialog=new-container`
        : undefined,
    newDatabaseHref:
      writable && canCreateItem(principal) ? `${containerPath(writable)}?dialog=add` : undefined,
    navOpen: sp.nav === "1",
    drawerHref: "/spells?nav=1",
    railCollapsed,
    railHref: railCollapsed ? "/spells" : "/spells?rail=0",
    closeHref: "/spells",
    spellsOpen: true,
  };

  const isGm = principal.role === "gm";
  const order = schoolOrder(schools);
  // Spells whose school is neither built in nor listed (a removed school, or
  // a typo in an import) still show, under their own name.
  const stray = [...new Set(spells.map((s) => s.school))].filter(
    (name) => name !== "" && !order.includes(name),
  );
  const groups = [...order, ...stray, ""]
    .map((school) => ({ school, spells: spells.filter((s) => s.school === school) }))
    .filter((g) => g.spells.length > 0 || (g.school !== "" && order.includes(g.school)));

  const notice = noticeFor(sp);

  return (
    <WorkspaceShell {...shell}>
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl p-3 md:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Icon name="sun" size={18} className="shrink-0 text-primary" />
            <h1 className="font-serif text-xl font-bold text-text">Spell library</h1>
            <Chip tone="neutral">
              {spells.length} {spells.length === 1 ? "spell" : "spells"}
            </Chip>
            {isGm ? null : <Chip tone="neutral">Read only</Chip>}
          </div>
          <p className="mt-2 text-base text-muted">
            This campaign&rsquo;s schools of magic and their spells. Only people at this table can
            see it. Add a spell to your character from the Spells tab on your sheet.
          </p>

          {notice ? (
            <p
              role="alert"
              className={`mt-4 flex items-start gap-2 rounded-md border p-3 text-base text-text ${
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

          {spells.length === 0 && !isGm ? (
            <div className="mt-8 flex flex-col items-center rounded-md border border-border bg-surface p-6 text-center">
              <div className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-surface2">
                <Icon name="sun" size={22} className="text-muted" />
              </div>
              <h2 className="font-serif text-lg font-bold text-text">No spells yet</h2>
              <p className="mt-1 max-w-[38ch] text-base text-muted">
                Your GM fills in the library. Until then, add spells by hand on your sheet&rsquo;s
                Spells tab.
              </p>
            </div>
          ) : null}

          <div className="mt-6 flex flex-col gap-6">
            {groups.map(({ school, spells: inSchool }) => (
              <section key={school || "general"} aria-labelledby={`school-${slug(school)}`}>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <h2 id={`school-${slug(school)}`} className="font-serif text-lg font-bold text-text">
                    {school || GENERAL_SCHOOL_LABEL}
                  </h2>
                  <Chip tone="neutral">{inSchool.length}</Chip>
                  {isGm && schools.includes(school) ? (
                    <form action={removeMagicSchoolAction} className="ml-auto">
                      <input type="hidden" name="name" value={school} />
                      <button
                        type="submit"
                        aria-label={`Remove the school ${school}`}
                        className="h-8 rounded-md border border-border px-2 text-sm text-muted hover:border-danger hover:text-danger"
                      >
                        Remove school
                      </button>
                    </form>
                  ) : null}
                </div>
                {inSchool.length === 0 ? (
                  <p className="text-sm text-faint">No spells in this school yet.</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {inSchool.map((spell) => (
                      <SpellCard key={spell.id} spell={spell} isGm={isGm} schools={order} />
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          {isGm ? <GmTools schools={order} spellCount={spells.length} /> : null}
        </div>
      </div>
    </WorkspaceShell>
  );
}

function noticeFor(sp: { error?: string; done?: string; imported?: string; lines?: string }) {
  if (sp.error === "import") {
    const lines = (sp.lines ?? "").split(",").filter((l) => /^\d+$/.test(l));
    return {
      tone: "danger" as const,
      text: lines.length
        ? `Nothing was imported: line${lines.length === 1 ? "" : "s"} ${lines.join(", ")} could not be read. Check each has a name and a rank from 0 to ${SPELL_RANK_MAX}.`
        : `Nothing was imported. Paste at most ${IMPORT_LIMIT} spells, one per line.`,
    };
  }
  if (sp.error) return MESSAGES[sp.error];
  if (sp.imported && /^\d+$/.test(sp.imported)) {
    return { tone: "success" as const, text: `Imported ${sp.imported} spells.` };
  }
  return sp.done ? MESSAGES[sp.done] : undefined;
}

function slug(school: string): string {
  return (school || "general").toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

function rankLabel(rank: number): string {
  return rank === 0 ? "Magic trick" : `Rank ${rank}`;
}

function SpellCard({
  spell,
  isGm,
  schools,
}: {
  spell: LibrarySpell;
  isGm: boolean;
  schools: string[];
}) {
  const stats = [
    ["Prerequisite", spell.prerequisite],
    ["Requirement", spell.requirement],
    ["Casting time", spell.castingTime],
    ["Range", spell.range],
    ["Duration", spell.duration],
  ].filter(([, value]) => value !== "");

  return (
    <li className="rounded-md border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-serif text-base font-bold text-text">{spell.name}</h3>
        <Chip tone={spell.rank === 0 ? "neutral" : "primary"}>{rankLabel(spell.rank)}</Chip>
      </div>
      {stats.length > 0 ? (
        <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {stats.map(([label, value]) => (
            <div key={label} className="flex gap-1">
              <dt className="text-muted">{label}:</dt>
              <dd className="text-text">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {spell.description ? (
        // Players read without selecting: friction against copying the
        // text out, not protection — anything on screen can be captured.
        <p className={`mt-2 whitespace-pre-line text-base text-text ${isGm ? "" : "select-none"}`}>
          {spell.description}
        </p>
      ) : null}

      {isGm ? (
        <div className="mt-2 flex flex-wrap items-start gap-2">
          <details className="min-w-0 flex-1">
            <summary className="inline-flex h-8 cursor-pointer list-none items-center rounded-md border border-border px-2 text-sm text-muted marker:content-[''] hover:border-primary hover:text-primary [&::-webkit-details-marker]:hidden">
              Edit<span className="sr-only"> {spell.name}</span>
            </summary>
            <form action={updateLibrarySpellAction} className="mt-2 flex flex-col gap-3">
              <input type="hidden" name="id" value={spell.id} />
              <SpellFields spell={spell} schools={schools} idPrefix={spell.id} />
              <button
                type="submit"
                className="flex h-10 items-center justify-center rounded-md bg-primary text-base font-bold text-invert hover:bg-primary-hover"
              >
                Save spell
              </button>
            </form>
          </details>
          <form action={deleteLibrarySpellAction}>
            <input type="hidden" name="id" value={spell.id} />
            <button
              type="submit"
              aria-label={`Delete ${spell.name} from the library`}
              className="h-8 rounded-md border border-border px-2 text-sm text-muted hover:border-danger hover:text-danger"
            >
              Delete
            </button>
          </form>
        </div>
      ) : null}
    </li>
  );
}

/** The fields of one spell, for adding and for editing. */
function SpellFields({
  spell,
  schools,
  idPrefix,
}: {
  spell?: LibrarySpell;
  schools: string[];
  idPrefix: string;
}) {
  const id = (field: string) => `${idPrefix}-${field}`;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <div>
          <label htmlFor={id("name")} className={LABEL}>
            Name
          </label>
          <input
            id={id("name")}
            name="name"
            required
            maxLength={80}
            autoComplete="off"
            defaultValue={spell?.name}
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor={id("rank")} className={LABEL}>
            Rank
          </label>
          <select id={id("rank")} name="rank" defaultValue={spell?.rank ?? 1} className={INPUT}>
            {RANKS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor={id("school")} className={LABEL}>
          School
        </label>
        <select id={id("school")} name="school" defaultValue={spell?.school ?? ""} className={INPUT}>
          {schools.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
          <option value="">{GENERAL_SCHOOL_LABEL}</option>
        </select>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ["prerequisite", "Prerequisite", 160, spell?.prerequisite],
            ["requirement", "Requirement", 120, spell?.requirement],
            ["castingTime", "Casting time", 60, spell?.castingTime],
            ["range", "Range", 60, spell?.range],
            ["duration", "Duration", 60, spell?.duration],
          ] as const
        ).map(([field, label, max, value]) => (
          <div key={field}>
            <label htmlFor={id(field)} className={LABEL}>
              {label}
            </label>
            <input
              id={id(field)}
              name={field}
              maxLength={max}
              autoComplete="off"
              defaultValue={value}
              className={INPUT}
            />
          </div>
        ))}
      </div>
      <div>
        <label htmlFor={id("description")} className={LABEL}>
          Description
        </label>
        <textarea
          id={id("description")}
          name="description"
          rows={4}
          maxLength={10000}
          defaultValue={spell?.description}
          className="w-full rounded-md border border-border bg-surface2 p-2 text-base text-text"
        />
      </div>
    </>
  );
}

function GmTools({ schools, spellCount }: { schools: string[]; spellCount: number }) {
  return (
    <div className="mt-10 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-serif text-lg font-bold text-text">Fill in the library</h2>
        {spellCount > 0 ? (
          // A plain link: the browser downloads the CSV the route returns.
          <a
            href="/spells/export"
            className="flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm text-text hover:border-primary hover:text-primary"
          >
            <Icon name="arrow-right" size={13} />
            Export CSV
          </a>
        ) : null}
      </div>

      <SpellImporter />

      <form
        action={addMagicSchoolAction}
        className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4"
      >
        <h3 className="text-base font-bold text-text">Add a school of magic</h3>
        <p className="text-sm text-muted">
          {BUILT_IN_SCHOOLS.join(", ")} are on every sheet already. A school you add here appears on
          every character sheet in this campaign as a magic skill (based on WIL).
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[12rem] flex-1">
            <label htmlFor="school-name" className={LABEL}>
              School name
            </label>
            <input id="school-name" name="name" required maxLength={40} autoComplete="off" className={INPUT} />
          </div>
          <button
            type="submit"
            className="flex h-10 items-center gap-2 rounded-md border border-border px-3 text-base text-text hover:border-primary hover:text-primary"
          >
            <Icon name="plus" size={14} />
            Add school
          </button>
        </div>
      </form>

      <form
        action={createLibrarySpellAction}
        className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4"
      >
        <h3 className="text-base font-bold text-text">Add a spell</h3>
        <SpellFields schools={schools} idPrefix="new-spell" />
        <button
          type="submit"
          className="flex h-10 items-center justify-center gap-2 rounded-md bg-primary text-base font-bold text-invert hover:bg-primary-hover"
        >
          <Icon name="plus" size={14} />
          Add spell
        </button>
      </form>

      <form
        action={importLibrarySpellsAction}
        className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4"
      >
        <h3 className="text-base font-bold text-text">Paste many spells</h3>
        <p className="text-sm text-muted">
          One spell per line, fields separated by <code className="font-mono">|</code>. Only the name
          is required; rank defaults to 1, and 0 is a magic trick. Leave the school empty for general
          magic. Add the school above first, so it shows on sheets.
        </p>
        <pre className="overflow-x-auto rounded-sm bg-surface2 p-2 font-mono text-xs text-muted">
          Name | School | Rank | Requirement | Casting time | Range | Duration | Description
        </pre>
        <label htmlFor="import-spells" className="sr-only">
          Spells to import
        </label>
        <textarea
          id="import-spells"
          name="spells"
          rows={8}
          required
          spellCheck={false}
          className="w-full rounded-md border border-border bg-surface2 p-2 font-mono text-sm text-text"
        />
        <button
          type="submit"
          className="flex h-10 items-center justify-center gap-2 rounded-md border border-border text-base text-text hover:border-primary hover:text-primary"
        >
          Import
        </button>
      </form>
    </div>
  );
}
