import { describe, expect, it } from "vitest";

import { parseCsv, spellsFromCsv, spellsToCsv } from "./spell-csv";
import type { LibrarySpell } from "./spells";

const spell = (fields: Partial<LibrarySpell>): LibrarySpell => ({
  id: "x",
  name: "Glimmer",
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

describe("parseCsv", () => {
  it("handles quotes, doubled quotes, commas and line breaks in a field", () => {
    expect(parseCsv('a,"b, c","say ""hi""","two\nlines"\r\nd,e,f,g\n')).toEqual([
      ["a", "b, c", 'say "hi"', "two\nlines"],
      ["d", "e", "f", "g"],
    ]);
  });

  it("ignores a byte-order mark and blank rows", () => {
    expect(parseCsv("﻿Name\n\n,\nGlimmer\n")).toEqual([["Name"], ["Glimmer"]]);
  });
});

describe("spellsFromCsv", () => {
  it("matches headers loosely and fills the rest with defaults", () => {
    const { spells, errors } = spellsFromCsv(
      "spell,CASTING_TIME,Rank,Prerequisites,ignored\nGlimmer,Action,2,Spark,zzz\nHush,,,,",
    );
    expect(errors).toEqual([]);
    expect(spells[0]).toMatchObject({ name: "Glimmer", castingTime: "Action", rank: 2, prerequisite: "Spark" });
    expect(spells[1]).toMatchObject({ name: "Hush", rank: 1, school: "" });
  });

  it("needs a Name column, and reports bad rows by their row in the sheet", () => {
    expect(spellsFromCsv("School,Rank\nX,1").errors[0]).toMatch(/Name/);
    const { spells, errors } = spellsFromCsv("Name,Rank\nGood,1\n,1\nBad,9");
    expect(spells.map((s) => s.name)).toEqual(["Good"]);
    expect(errors.map((e) => e.slice(0, 5))).toEqual(["Row 3", "Row 4"]);
  });
});

describe("spellsToCsv", () => {
  it("round-trips through spellsFromCsv, including awkward text", () => {
    const original = [
      spell({ name: "Glimmer", school: "Test School", rank: 0, description: 'A "small", bright\nlight.' }),
      spell({ name: "Ward", rank: 6, prerequisite: "Glimmer or Hush", range: "10 m" }),
    ];
    const { spells, errors } = spellsFromCsv(spellsToCsv(original));
    expect(errors).toEqual([]);
    expect(spells).toEqual(original.map(({ id: _id, ...rest }) => rest));
  });

  it("defuses cells a spreadsheet would run as a formula, and Import undoes it", () => {
    const csv = spellsToCsv([spell({ name: "=HYPERLINK(1)", description: "-2 to hit" })]);
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(spellsFromCsv(csv).spells[0]).toMatchObject({ name: "=HYPERLINK(1)", description: "-2 to hit" });
  });
});
