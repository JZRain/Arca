import { describe, expect, it } from "vitest";

import {
  type PdfPageText,
  type PdfTextItem,
  linesFromPages,
  spellsFromPdfText,
  titleCase,
  toPdfTextItem,
} from "./spell-pdf";

/**
 * The PDF reader against made-up pages laid out the way a Dragonbane book
 * sets its spells: two columns, a star bullet before each stat line, chapter
 * headings naming the school, a "Magic Tricks" box with bold names that runs
 * across both columns, and a running footer. All text here is invented.
 */

const W = 600;
const H = 800;
const LEFT = 60;
const RIGHT = 320;

const item = (str: string, x: number, y: number, size = 10, font = "regular"): PdfTextItem => ({
  str,
  x,
  y,
  width: str.length * size * 0.5,
  size,
  font,
  rotated: false,
});

/** A stat line as the book sets it: a star bullet, then "Label: value". */
const stat = (label: string, value: string, x: number, y: number) => [
  item("✦", x - 10, y - 1, 10, "dingbat"),
  item(`${label}: ${value}`, x, y),
];

const page1: PdfPageText = {
  width: W,
  height: H,
  items: [
    item("SPELLBOOK OF TESTS", LEFT, 760, 26),
    { ...item("ELEMENTS OF TESTING", LEFT, 700, 30), width: 200 },
    item("RANK 1", LEFT, 660, 23),
    item("GLIMMER", LEFT, 630, 12),
    ...stat("Rank", "1", LEFT, 616),
    ...stat("Prerequisite", "Any school of magic", LEFT, 604),
    ...stat("Requirement", "Word", LEFT, 592),
    ...stat("Casting Time", "Action", LEFT, 580),
    ...stat("Range", "10 meters", LEFT, 568),
    ...stat("Duration", "Instant", LEFT, 556),
    item("A small light appears and hov-", LEFT, 544),
    item("ers above your hand.", LEFT, 532),
    item("It fades at dawn.", LEFT, 508),
    item("WARD", LEFT, 480, 12),
    ...stat("Rank", "2", LEFT, 466),
    ...stat("Prerequisite", "GLIMMER or a very long name that", LEFT, 454),
    item("wraps onto the next line", LEFT, 442),
    ...stat("Requirement", "Gesture", LEFT, 430),
    ...stat("Casting Time", "Reaction", LEFT, 418),
    ...stat("Range", "Touch", LEFT, 406),
    // The stat block breaks at the bottom of the column…
    item("Page footer text", LEFT, 30, 7),
    item("12", 300, 18, 9),
    // …a tricks box sits at the top of the right column, spanning both…
    item("MAGIC TRICKS", RIGHT, 740, 12),
    item("SPARK:", RIGHT, 726, 10, "bold"),
    item("A tiny spark.", RIGHT + 40, 726),
    item("PUFF:", RIGHT, 702, 10, "bold"),
    item("A puff of air that", RIGHT + 34, 702),
    item("cools soup.", RIGHT, 690),
    // …and the spell carries on below it.
    ...stat("Duration", "Stretch", RIGHT, 600),
    item("Blocks the next attack.", RIGHT, 588),
    item("RECIPES", RIGHT, 520, 30),
    item("TEST TONIC", RIGHT, 490, 12),
    ...stat("Rank", "1", RIGHT, 476),
    item("A bitter drink.", RIGHT, 464),
    item("rotated label", 5, 400, 10),
  ],
};
// The last item is on its side, like a spine label.
page1.items[page1.items.length - 1]!.rotated = true;

describe("linesFromPages", () => {
  it("reads the left column, then the right, without footers, bullets or rotated text", () => {
    const lines = linesFromPages([page1]).map((l) => l.text);
    expect(lines).not.toContain("Page footer text");
    expect(lines).not.toContain("12");
    expect(lines).not.toContain("rotated label");
    expect(lines).toContain("Rank: 1");
    expect(lines.indexOf("Range: Touch")).toBeLessThan(lines.indexOf("MAGIC TRICKS"));
  });

  it("splits a row that crosses the middle of the page into two columns", () => {
    const lines = linesFromPages([
      { width: W, height: H, items: [item("left words", LEFT, 400), item("right words", 305, 400)] },
    ]);
    expect(lines.map((l) => [l.text, l.col])).toEqual([
      ["left words", 0],
      ["right words", 1],
    ]);
  });
});

describe("spellsFromPdfText", () => {
  const spells = spellsFromPdfText([page1]);
  const byName = (name: string) => spells.find((s) => s.name === name);

  it("finds every spell with its stat block, school and page", () => {
    expect(byName("Glimmer")).toMatchObject({
      school: "Elements of Testing",
      rank: 1,
      prerequisite: "Any school of magic",
      requirement: "Word",
      castingTime: "Action",
      range: "10 meters",
      duration: "Instant",
      page: 1,
    });
  });

  it("rejoins hyphenated words and keeps paragraph breaks", () => {
    expect(byName("Glimmer")?.description).toBe("A small light appears and hovers above your hand.\nIt fades at dawn.");
  });

  it("joins a wrapped stat value, and finishes a stat block that a tricks box interrupted", () => {
    expect(byName("Ward")).toMatchObject({
      prerequisite: "GLIMMER or a very long name that wraps onto the next line",
      duration: "Stretch",
      description: "Blocks the next attack.",
    });
  });

  it("reads magic tricks from their bold names, across both columns of the box", () => {
    expect(byName("Spark")).toMatchObject({ rank: 0, school: "Elements of Testing", description: "A tiny spark." });
    expect(byName("Puff")?.description).toBe("A puff of air that cools soup.");
  });

  it("files recipes under their own heading, without a casting time", () => {
    expect(byName("Test Tonic")).toMatchObject({ school: "Recipes", castingTime: "" });
  });
});

describe("helpers", () => {
  it("title-cases only all-capital text", () => {
    expect(titleCase("GENERAL MAGIC")).toBe("General Magic");
    expect(titleCase("CLOAK OF THE NIGHT")).toBe("Cloak of the Night");
    expect(titleCase("Already Fine")).toBe("Already Fine");
  });

  it("maps a PDF.js text item, and skips entries without text", () => {
    expect(toPdfTextItem({ str: "Hi", transform: [10, 0, 0, 10, 5, 6], width: 9, fontName: "f1" })).toEqual({
      str: "Hi",
      x: 5,
      y: 6,
      width: 9,
      size: 10,
      font: "f1",
      rotated: false,
    });
    expect(toPdfTextItem({ transform: [1, 0, 0, 1, 0, 0] })).toBeNull();
  });
});
