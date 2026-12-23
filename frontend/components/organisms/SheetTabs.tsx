import Link from "next/link";

import { Icon, type IconName } from "@frontend/components/atoms/Icon";
import type { SheetTab } from "@frontend/components/organisms/CharacterSheet";

const SHEET_TABS: { key: SheetTab; label: string; icon: IconName }[] = [
  { key: "sheet", label: "Sheet", icon: "users" },
  { key: "abilities", label: "Abilities", icon: "arrow-up" },
  { key: "spells", label: "Spells", icon: "eye" },
  { key: "dice", label: "Dice", icon: "d20" },
];

/** The `?tab=` value as a tab; anything unknown is the sheet itself. */
export function sheetTabFrom(value: string | undefined): SheetTab {
  return SHEET_TABS.find((t) => t.key === value)?.key ?? "sheet";
}

/**
 * A character's tabs: Inventory (their container), then the sheet's own
 * sections. The same bar sits in the same place on the container page and on
 * the sheet, so the pack reads as one more tab and not as somewhere else.
 *
 * Links, not client state, so a tab is an address — "open my spells" is a
 * bookmark — and each loads only what it shows.
 */
export function SheetTabs({
  sheetHref,
  inventoryHref,
  active,
  railCollapsed,
}: {
  sheetHref: string;
  /** Null when viewing a party member's sheet: their pack is not shown. */
  inventoryHref: string | null;
  active: SheetTab | "inventory";
  /** Carried from tab to tab, so a collapsed sidebar stays collapsed. */
  railCollapsed: boolean;
}) {
  const withState = (path: string, tab?: SheetTab) => {
    const p = new URLSearchParams();
    if (tab && tab !== "sheet") p.set("tab", tab);
    if (railCollapsed) p.set("rail", "0");
    const qs = p.toString();
    return qs ? `${path}?${qs}` : path;
  };
  const tabs: { key: string; label: string; icon: IconName; href: string }[] = [
    ...(inventoryHref
      ? [{ key: "inventory", label: "Inventory", icon: "pack" as const, href: withState(inventoryHref) }]
      : []),
    ...SHEET_TABS.map((t) => ({ ...t, href: withState(sheetHref, t.key) })),
  ];

  return (
    <nav aria-label="Character sheet sections" className="flex flex-wrap gap-1">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium ${
            t.key === active
              ? "border-primary bg-primary text-invert"
              : "border-border bg-surface text-text hover:bg-surface2"
          }`}
        >
          <Icon name={t.icon} size={14} />
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
