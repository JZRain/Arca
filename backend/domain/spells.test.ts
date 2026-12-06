import { describe, expect, it } from "vitest";

import { castsSpells, skillsFor } from "./character";
import { BUILT_IN_SCHOOLS, IMPORT_LIMIT, parseSpellImport, schoolOrder, sheetNotesFor } from "./spells";

describe("parseSpellImport", () => {
  it("reads one spell per line, splitting on |", () => {
    const { spells, errors } = parseSpellImport(
      "Name | School | Rank | Requirement | Casting time | Range | Duration | Description\n" +
        "Spark | Test School | 0 | Word | Action | 10 m | Instant | A small light.\n" +
        "\n# a comment\n" +
        "Ward | | 2\n" +
        "Lonely",
    );
    expect(errors).toEqual([]);
    expect(spells.map((s) => [s.name, s.school, s.rank])).toEqual([
      ["Spark", "Test School", 0],
      ["Ward", "", 2],
      ["Lonely", "", 1],
    ]);
    expect(spells[0]).toMatchObject({
      requirement: "Word",
      castingTime: "Action",
      range: "10 m",
      duration: "Instant",
      description: "A small light.",
    });
  });

  it("keeps a | inside the description", () => {
    const { spells } = parseSpellImport("Fork | | 1 | | | | | left | right");
    expect(spells[0]?.description).toBe("left | right");
  });

  it("names every bad line and keeps the good ones apart", () => {
    const { errors } = parseSpellImport("Good | | 1\n | | 1\nBad | | 9");
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/^Line 2/);
    expect(errors[1]).toMatch(/^Line 3/);
  });

  it("refuses more than the limit", () => {
    const text = Array.from({ length: IMPORT_LIMIT + 1 }, (_, i) => `Spell ${i}`).join("\n");
    const { spells, errors } = parseSpellImport(text);
    expect(spells).toEqual([]);
    expect(errors).toHaveLength(1);
  });
});

describe("a campaign's own schools", () => {
  it("are magic skills on WIL, after the book's", () => {
    const all = skillsFor(["Test School", "Animism"]);
    expect(all.filter((s) => s.kind === "magic").map((s) => s.name)).toEqual([
      ...BUILT_IN_SCHOOLS,
      "Test School",
    ]);
    expect(all.find((s) => s.name === "Test School")?.attribute).toBe("WIL");
  });

  it("open the spells section once trained", () => {
    const skills = { "Test School": { trained: true, marked: false } };
    expect(castsSpells(skills)).toBe(false);
    expect(castsSpells(skills, ["Test School"])).toBe(true);
  });

  it("are listed after the built-in schools, without duplicates", () => {
    expect(schoolOrder(["Zeta", "Mentalism"])).toEqual([...BUILT_IN_SCHOOLS, "Zeta"]);
  });
});

describe("sheetNotesFor", () => {
  it("is the stat line, skipping blanks", () => {
    expect(
      sheetNotesFor({
        name: "x",
        school: "",
        rank: 1,
        prerequisite: "",
        requirement: "Word",
        castingTime: "",
        range: "Touch",
        duration: "",
        description: "long text",
      }),
    ).toBe("Requirement: Word · Range: Touch");
  });
});
