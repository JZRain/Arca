/**
 * What changed, newest first — shown in the banner along the top of the app
 * (the newest entry) and in full at /changelog.
 *
 * Written for the table, not for developers: what a player or GM will notice.
 * Add an entry at the TOP with a new, unique `id` when a release changes
 * something visible; the banner reappears for everyone who dismissed the last
 * one, because dismissal is remembered per entry id.
 */
export interface ChangelogEntry {
  /** Unique and stable — what a dismissal is remembered against. */
  id: string;
  /** ISO date, shown as written. */
  date: string;
  title: string;
  changes: string[];
}

export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    id: "2026-12-23-inventory-tab",
    date: "2026-12-23",
    title: "Inventory is a tab on the character sheet",
    changes: [
      "Inventory, Sheet, Abilities, Spells and Dice stay in one row wherever you are on a character.",
    ],
  },
  {
    id: "2026-12-06-spell-import",
    date: "2026-12-06",
    title: "Import spells from a PDF or CSV",
    changes: [
      "GMs can import a whole spell chapter from a rulebook PDF: it is read on your computer, never uploaded.",
      "Check what was found first: rename schools, leave groups out, untick single spells.",
      "Importing the same book again updates spells instead of doubling them.",
      "Export the library as a CSV, edit it in a spreadsheet, and import it back.",
      "Spells now have a prerequisite, and ranks go up to 6.",
    ],
  },
  {
    id: "2026-11-29-spell-library",
    date: "2026-11-29",
    title: "A spell library for your campaign",
    changes: [
      "Spell library in the sidebar: the campaign's schools of magic and their spells, visible only to your table.",
      "GMs add schools and spells one at a time, or paste a whole list at once.",
      "A school the GM adds shows up on every character sheet as a magic skill.",
      "On your sheet's Spells tab, add a spell straight from the library.",
    ],
  },
  {
    id: "2026-11-29-campaign-settings",
    date: "2026-11-29",
    title: "Default campaign, and deleting a campaign",
    changes: [
      "GMs have Campaign settings in the campaign menu.",
      "Make your campaign the default: new sign-ups join it, and it opens first for people in several campaigns.",
      "Delete a campaign by typing its name. The default campaign can't be deleted. Make another one the default first.",
    ],
  },
  {
    id: "2026-11-29-item-comments",
    date: "2026-11-29",
    title: "Comments belong to their item",
    changes: [
      "Each item has its own comments — no more seeing the whole container's thread on every item.",
      "Delete your own comments (the GM can delete any). Deleting a comment removes its replies too.",
    ],
  },
  {
    id: "2026-11-19-table-feedback",
    date: "2026-11-19",
    title: "Party sheets, spells, tabs and a boon/bane scale",
    changes: [
      "See your party's character sheets (read-only) under Party in the sidebar — their packs stay private.",
      "Character sheets have tabs: Inventory, Sheet, Abilities, Spells, Dice.",
      "Spells: prepare up to your INT base chance, cast at power 1–3 for 2 WP each; magic tricks cost 1 WP.",
      "Rolls use a scale from −3 (banes) to +3 (boons); if TaleSpire sends no result, type it in.",
      "Weapon damage includes your STR or AGL damage bonus.",
      "Money is counted from the coins in your pack.",
      "Portraits from an image link; item details open as a card in the middle; catalogue search.",
    ],
  },
  {
    id: "2026-11-16-automatic-rolls",
    date: "2026-11-16",
    title: "Rolls that judge themselves",
    changes: [
      "The d20 beside a skill or attribute rolls the check and tells you: Success, Failure, Dragon or Demon.",
      "Each roll asks Boon, Normal or Bane — and suggests a bane from the attribute's condition or armour that lists the skill.",
      "A Dragon or a Demon marks the skill for advancement on its own.",
      "Inside TaleSpire the dice still land in your tray; Arca reads the result back. Reinstall the Symbiote once to get this.",
      "Heroic abilities have a Use button that spends their WP (with Undo).",
      "Pick your armour and helmet from your pack; known armour fills in its rating and banes.",
    ],
  },
  {
    id: "2026-11-16-talespire-accounts",
    date: "2026-11-16",
    title: "Plain links, smoother TaleSpire, password help",
    changes: [
      "Links are just the name now — /c/guild-stash — and old links still work, even after a rename.",
      "Inside TaleSpire, Arca opens straight into your campaign once your GM links the two.",
      "You stay signed in while you keep using Arca.",
      "Forgot your password? Ask from the sign-in screen and your GM can reset it.",
      "Change your password from your name in the top bar.",
      "An installer for the TaleSpire Symbiote.",
    ],
  },
  {
    id: "2026-11-16-sheet-advancement",
    date: "2026-11-16",
    title: "Advancement, kin and a roomier sheet",
    changes: [
      "Skills: an Advancement button walks every marked skill — roll to beat the level, then Raised +1 or No change.",
      "Skill levels can be edited with Edit levels; skill names no longer get cut off.",
      "Kin is a dropdown of every kin, plus Custom… for your own.",
      "Heroic abilities and spells read plainly; the pencil opens one for editing.",
      "The sheet uses the full width, and the dice roller is on the sheet.",
      "Dialogs keep what you typed when a save is refused.",
    ],
  },
  {
    id: "2026-11-16-urls-theme",
    date: "2026-11-16",
    title: "Readable links, TaleSpire colours, new icon",
    changes: [
      "Links read like /c/party-wagon-1a2b3c4d; old links still work.",
      "Inside TaleSpire, Arca uses TaleSpire's colours and font.",
      "A new app icon.",
    ],
  },
  {
    id: "2026-11-15-inventory-slots",
    date: "2026-11-15",
    title: "Inventory slots and tiny items",
    changes: [
      "The sheet counts inventory slots from STR; worn armour, weapons at hand and tiny items take none.",
      "Tag an item tiny to list it under Tiny items.",
    ],
  },
  {
    id: "2026-11-15-dragonbane-sheet",
    date: "2026-11-15",
    title: "A Dragonbane character sheet, and TaleSpire dice",
    changes: [
      "Heroic abilities, armour and helmet, money, rest, and weapons at hand.",
      "Inside TaleSpire, the d20 beside a skill puts the roll in your dice tray.",
      "Container pages load much faster.",
    ],
  },
];

export const LATEST_CHANGE: ChangelogEntry | undefined = CHANGELOG[0];
