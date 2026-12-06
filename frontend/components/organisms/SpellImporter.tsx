"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";

import { importSpellBatchAction } from "@backend/actions/spells";
import { spellsFromCsv } from "@backend/domain/spell-csv";
import { type ParsedSpell, spellsFromPdfText } from "@backend/domain/spell-pdf";
import { GENERAL_SCHOOL_LABEL, IMPORT_BATCH, IMPORT_LIMIT } from "@backend/domain/spells";
import { Button } from "@frontend/components/atoms/Button";
import { Icon } from "@frontend/components/atoms/Icon";
import { readPdfText } from "@frontend/lib/read-pdf";

/**
 * Import spells from a rulebook PDF or a CSV file.
 *
 * Everything up to the last step happens in the GM's browser: the file is
 * read here (a rulebook PDF is far bigger than a request may be, and it never
 * needs to leave their machine), the spells found are shown for checking —
 * each school can be renamed or left out, each spell unticked — and only then
 * are the chosen spells sent, in small batches.
 */

interface SchoolChoice {
  /** The school's name in Arca; empty is general magic. */
  target: string;
  include: boolean;
  count: number;
}

type Phase =
  | { kind: "idle" }
  | { kind: "reading"; done: number; total: number }
  | { kind: "preview" }
  | { kind: "importing"; done: number; total: number }
  | { kind: "done"; added: number; updated: number; schoolsAdded: number }
  | { kind: "error"; message: string };

const INPUT =
  "h-9 w-full rounded-md border border-border bg-surface2 px-2 text-sm text-text placeholder:text-faint";

/** A PDF chapter heading → the school it most likely is in Arca. */
function defaultTarget(source: string): string {
  return /general/i.test(source) ? "" : source;
}

/** Entries without a casting time are a book's recipes or enchantments,
 *  not spells: those groups start unticked. */
function looksLikeSpells(spells: readonly ParsedSpell[]): boolean {
  const ranked = spells.filter((s) => s.rank > 0);
  if (ranked.length === 0) return true;
  return ranked.filter((s) => s.castingTime !== "").length / ranked.length >= 0.5;
}

export function SpellImporter() {
  const router = useRouter();
  const fileId = useId();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [fileName, setFileName] = useState("");
  const [found, setFound] = useState<ParsedSpell[]>([]);
  const [schools, setSchools] = useState<Record<string, SchoolChoice>>({});
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [warnings, setWarnings] = useState<string[]>([]);

  const chosen = useMemo(
    () => found.filter((s, i) => !skipped.has(i) && schools[s.sourceSchool]?.include),
    [found, skipped, schools],
  );

  const load = (spells: ParsedSpell[], notes: string[]) => {
    const groups: Record<string, SchoolChoice> = {};
    for (const source of new Set(spells.map((s) => s.sourceSchool))) {
      const inGroup = spells.filter((s) => s.sourceSchool === source);
      groups[source] = {
        target: defaultTarget(source),
        include: looksLikeSpells(inGroup),
        count: inGroup.length,
      };
    }
    setFound(spells);
    setSchools(groups);
    setSkipped(new Set());
    setWarnings(notes);
    setPhase(
      spells.length > 0
        ? { kind: "preview" }
        : {
            kind: "error",
            message:
              "No spells were found in that file. A PDF needs lines like “Rank: 1” and “Casting Time: Action” under each spell's name; a CSV needs a header row with a Name column.",
          },
    );
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    try {
      if (/\.csv$/i.test(file.name) || file.type === "text/csv") {
        const { spells, errors } = spellsFromCsv(await file.text());
        load(
          spells.map((s) => ({ ...s, sourceSchool: s.school, page: 0 })),
          errors.slice(0, 10),
        );
        return;
      }
      setPhase({ kind: "reading", done: 0, total: 0 });
      const pages = await readPdfText(file, (done, total) => setPhase({ kind: "reading", done, total }));
      const spells = spellsFromPdfText(pages);
      load(
        spells.slice(0, IMPORT_LIMIT),
        spells.length > IMPORT_LIMIT ? [`Only the first ${IMPORT_LIMIT} spells are shown.`] : [],
      );
    } catch {
      setPhase({
        kind: "error",
        message: "That file could not be read. Is it a PDF with selectable text, or a CSV?",
      });
    }
  };

  const runImport = async () => {
    const spells = chosen.map(({ sourceSchool, page: _page, ...spell }) => ({
      ...spell,
      school: schools[sourceSchool]?.target.trim() ?? spell.school,
    }));
    const schoolNames = [...new Set(spells.map((s) => s.school).filter((s) => s !== ""))];
    const totals = { added: 0, updated: 0, schoolsAdded: 0 };
    setPhase({ kind: "importing", done: 0, total: spells.length });
    for (let i = 0; i < spells.length; i += IMPORT_BATCH) {
      const batch = spells.slice(i, i + IMPORT_BATCH);
      const result = await importSpellBatchAction({
        schools: i === 0 ? schoolNames : [],
        spells: batch,
      }).catch(() => ({ ok: false as const, error: "The connection dropped." }));
      if (!result.ok) {
        setPhase({
          kind: "error",
          message: `${result.error} ${i} of ${spells.length} were imported; importing again is safe — spells already in the library are updated, not doubled.`,
        });
        return;
      }
      totals.added += result.added;
      totals.updated += result.updated;
      totals.schoolsAdded += result.schoolsAdded;
      setPhase({ kind: "importing", done: Math.min(i + IMPORT_BATCH, spells.length), total: spells.length });
    }
    setPhase({ kind: "done", ...totals });
    router.refresh();
  };

  const reset = () => {
    setPhase({ kind: "idle" });
    setFound([]);
    setFileName("");
  };

  const setSchool = (source: string, patch: Partial<SchoolChoice>) =>
    setSchools((all) => ({ ...all, [source]: { ...all[source]!, ...patch } }));
  const toggleSpell = (index: number) =>
    setSkipped((all) => {
      const next = new Set(all);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  return (
    <section
      aria-labelledby={`${fileId}-title`}
      className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4"
    >
      <h3 id={`${fileId}-title`} className="text-base font-bold text-text">
        Import from a PDF or CSV
      </h3>
      <p className="text-sm text-muted">
        Pick a rulebook PDF or a CSV file. It is read on this computer and never uploaded; you
        check what was found before anything is saved. A CSV needs a header row: Name, School,
        Rank, Prerequisite, Requirement, Casting time, Range, Duration, Description.
      </p>

      {phase.kind === "idle" || phase.kind === "error" || phase.kind === "done" ? (
        <div>
          <label htmlFor={fileId} className="mb-1 block text-sm font-medium text-text">
            PDF or CSV file
          </label>
          <input
            id={fileId}
            type="file"
            accept=".pdf,.csv,application/pdf,text/csv"
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = "";
            }}
            className="block w-full text-sm text-text file:mr-3 file:h-9 file:rounded-md file:border file:border-border file:bg-surface2 file:px-3 file:text-sm file:text-text"
          />
        </div>
      ) : null}

      <div aria-live="polite">
        {phase.kind === "reading" ? (
          <Progress
            label={phase.total ? `Reading ${fileName}: page ${phase.done} of ${phase.total}` : `Opening ${fileName}…`}
            value={phase.total ? phase.done / phase.total : 0}
          />
        ) : null}
        {phase.kind === "importing" ? (
          <Progress label={`Importing: ${phase.done} of ${phase.total}`} value={phase.done / phase.total} />
        ) : null}
        {phase.kind === "error" ? (
          <p role="alert" className="flex items-start gap-2 rounded-md border border-danger bg-danger-weak p-3 text-sm text-text">
            <Icon name="alert" size={14} className="mt-0.5 shrink-0 text-danger" />
            <span>{phase.message}</span>
          </p>
        ) : null}
        {phase.kind === "done" ? (
          <p role="status" className="flex items-start gap-2 rounded-md border border-border bg-success-weak p-3 text-sm text-text">
            <Icon name="check" size={14} className="mt-0.5 shrink-0 text-success" />
            <span>
              Imported: {phase.added} new, {phase.updated} updated
              {phase.schoolsAdded ? `, ${phase.schoolsAdded} new ${phase.schoolsAdded === 1 ? "school" : "schools"}` : ""}.
            </span>
          </p>
        ) : null}
      </div>

      {phase.kind === "preview" ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text">
            Found <strong>{found.length}</strong> in {fileName}:{" "}
            {found.filter((s) => s.rank > 0).length} spells and {found.filter((s) => s.rank === 0).length}{" "}
            magic tricks.
          </p>
          {warnings.length > 0 ? (
            <ul className="list-disc pl-5 text-sm text-muted">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : null}

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium text-text">
              Schools — rename to match yours, or leave a group out
            </legend>
            {Object.entries(schools).map(([source, choice]) => (
              <div key={source || "none"} className="grid items-center gap-2 sm:grid-cols-[auto_1fr_1fr]">
                <label className="flex items-center gap-2 text-sm text-text">
                  <input
                    type="checkbox"
                    checked={choice.include}
                    onChange={(e) => setSchool(source, { include: e.target.checked })}
                    className="h-4 w-4"
                  />
                  <span className="min-w-[10rem]">
                    {source || GENERAL_SCHOOL_LABEL} ({choice.count})
                  </span>
                </label>
                <span className="text-xs text-muted sm:text-right">becomes</span>
                <input
                  aria-label={`School in Arca for ${source || GENERAL_SCHOOL_LABEL}`}
                  value={choice.target}
                  maxLength={40}
                  placeholder={GENERAL_SCHOOL_LABEL}
                  disabled={!choice.include}
                  onChange={(e) => setSchool(source, { target: e.target.value })}
                  className={INPUT}
                />
              </div>
            ))}
          </fieldset>

          <details>
            <summary className="cursor-pointer text-sm font-medium text-text">
              Check each spell ({chosen.length} chosen)
            </summary>
            <ul className="mt-2 max-h-80 overflow-y-auto rounded-md border border-border">
              {found.map((spell, index) =>
                schools[spell.sourceSchool]?.include ? (
                  <li key={`${spell.sourceSchool}-${spell.name}`} className="border-b border-border px-3 py-2 last:border-b-0">
                    <label className="flex items-start gap-2 text-sm text-text">
                      <input
                        type="checkbox"
                        checked={!skipped.has(index)}
                        onChange={() => toggleSpell(index)}
                        className="mt-0.5 h-4 w-4"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{spell.name}</span>{" "}
                        <span className="text-muted">
                          · {spell.rank === 0 ? "trick" : `rank ${spell.rank}`}
                          {spell.castingTime ? ` · ${spell.castingTime}` : ""}
                          {spell.page ? ` · p. ${spell.page}` : ""}
                          {spell.description ? "" : " · no description found"}
                        </span>
                      </span>
                    </label>
                  </li>
                ) : null,
              )}
            </ul>
          </details>

          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon="check" onClick={() => void runImport()} disabled={chosen.length === 0}>
              Import {chosen.length} {chosen.length === 1 ? "spell" : "spells"}
            </Button>
            <Button variant="ghost" onClick={reset}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** A determinate bar: the work has a known length, so it is shown, not spun. */
function Progress({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm text-muted">{label}</span>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        className="h-2 w-full overflow-hidden rounded-full bg-surface2"
      >
        <div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round(value * 100)}%` }} />
      </div>
    </div>
  );
}
