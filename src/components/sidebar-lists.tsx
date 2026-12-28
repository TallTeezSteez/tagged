"use client";

import { FilterIcon, FilterRows } from "@/components/project/filter-view";
import { projectPaneHref } from "@/lib/in-pane";

// The computer menu's lists in the Lists layout: Inbox, then
// Today, Upcoming, Anytime, Someday, Logbook and Calendar, each a 34px row with its colored
// icon and count; the chosen one is tinted. Upkeep sits with the menu pages (Home),
// and Weekly Review and Finance right under them.
// Counts come from src/lib/lists.ts so they match the Projects page.
import Link from "next/link";
import { MEALS_PAGES } from "@/components/meals/parts";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown } from "@/components/icons";
import { ListIcon, Pie } from "@/components/ios";
import { listBuckets } from "@/lib/lists";
import { daysFromToday, shortDate } from "@/lib/dates";
import { stepsFor, useShowCalendar, useStore } from "@/lib/store";
import type { Card, Item, MaintenanceItem, Person } from "@/lib/types";

const LISTS = [
  { key: "today", label: "Today" },
  { key: "upcoming", label: "Upcoming" },
  { key: "anytime", label: "Anytime" },
  { key: "someday", label: "Someday" },
  { key: "logbook", label: "Logbook" },
  { key: "matrix", label: "Matrix" },
  { key: "calendar", label: "Calendar" },
] as const;

// The shared theme's side menu text (theme `.navbtn`, the same as Drift's menu, since 2026-11-12):
// 14px (--fs-md) medium, the same weight picked or not, the picked one on --accent-soft. The 23px
// icons close to the text are still Tagged's own (from Things).
export const MENU_ICON = 23;
export const sidebarRow = (active: boolean) =>
  `flex min-h-[27px] items-center gap-[5px] rounded-sm pr-2.5 pl-1.5 text-(length:--fs-md) font-medium menu-collapsed:justify-center menu-collapsed:px-0 ${
    active ? "bg-accent-soft" : ""
  }`;

export function SidebarLists({
  cards,
  items,
  maintenance,
  person,
  current,
  folded,
  inbox,
  bar = false,
}: {
  cards: Card[];
  /** Steps, for the steps set for Today in Today's count. */
  items: Item[];
  maintenance: MaintenanceItem[];
  person: Person | null;
  /** The list showing on the Projects page right now (?l=), or null off the page. */
  current: string | null;
  /** Class that hides text when the menu is folded to icons. */
  folded: string;
  /** How many Inbox items are waiting, or null before the inbox migration. */
  inbox: number | null;
  /** With the app bar (2026-11-12): Matrix and Calendar are on the bar, not in this list. */
  bar?: boolean;
}) {
  const pathname = usePathname();
  const showCalendar = useShowCalendar();
  const { todos } = useStore();
  const { counts } = listBuckets(cards, maintenance, person, items, todos);
  const href = (key: string) => {
    if (key === "calendar") return "/calendar";
    const q = new URLSearchParams({ l: key });
    if (person) q.set("p", person);
    return `/projects?${q}`;
  };
  const isActive = (key: string) =>
    key === "calendar" ? pathname.startsWith("/calendar") : current === key;
  return (
    <div className="mt-2 flex flex-col">
      {inbox !== null && (
        <Link href={href("inbox")} title="Inbox" className={`inbox-row mb-4 ${sidebarRow(isActive("inbox"))}`}>
          <ListIcon list="inbox" size={MENU_ICON} />
          <span className={`flex-1 ${folded}`}>Inbox</span>
          {inbox > 0 && (
            <span className={`flex h-5 min-w-5 items-center justify-center rounded-pill bg-err px-1.5 text-[11px] font-semibold text-accent-ink ${folded}`}>
              {inbox}
            </span>
          )}
        </Link>
      )}
      {LISTS.filter((l) => (bar ? l.key !== "calendar" && l.key !== "matrix" : showCalendar || l.key !== "calendar")).map(({ key, label }) => {
        const count = key === "logbook" || key === "matrix" || key === "calendar" ? 0 : counts[key];
        return (
          // Like Things: a small gap after Inbox, and Logbook set a little apart from Someday.
          <Link key={key} href={href(key)} title={label} className={`${key === "logbook" ? "mt-4" : ""} ${sidebarRow(isActive(key))}`}>
            <ListIcon list={key} size={MENU_ICON} />
            <span className={`flex-1 ${folded}`}>{label}</span>
            {count > 0 && (
              <span className={`text-[12px] tabular-nums ${folded} text-muted`}>{count}</span>
            )}
          </Link>
        );
      })}
      {/* Saved filters (2026-11-13), under the lists. */}
      <FilterRows
        row={(h, f) => (
          <Link key={f.id} href={h} title={f.name} className={sidebarRow(current === `filter:${f.id}`)}>
            <FilterIcon emoji={f.emoji} size={MENU_ICON} />
            <span className={`flex-1 ${folded}`}>{f.name}</span>
          </Link>
        )}
      />
    </div>
  );
}

/** Finance and Meals, under the menu pages. Their screens fold under them with a chevron,
 *  folded until opened. */
export function SidebarExtras({ folded, finance, meals }: { folded: string; finance: boolean; meals: boolean }) {
  const pathname = usePathname();
  const [financeOpen, setFinanceOpen] = useState(false);
  const [mealsOpen, setMealsOpen] = useState(false);
  return (
    <>
      {finance && (
        <>
          <div className="group relative">
            <Link href="/finance" title="Finance" className={`${sidebarRow(pathname === "/finance")} pr-8`}>
              <ListIcon list="finance" size={MENU_ICON} />
              <span className={`flex-1 ${folded}`}>Finance</span>
            </Link>
            {/* Its screens fold under it; folded until opened. */}
            <button
              type="button"
              aria-label={financeOpen ? "Hide Finance pages" : "Show Finance pages"}
              aria-expanded={financeOpen}
              onClick={() => setFinanceOpen((o) => !o)}
              className={`absolute top-1/2 right-1 flex size-7 -translate-y-1/2 items-center justify-center rounded-pill text-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100 ${folded}`}
            >
              <ChevronDown className={`size-[11px] transition-transform ${financeOpen ? "" : "-rotate-90"}`} />
            </button>
          </div>
          {financeOpen && (
            <div className={`flex flex-col gap-px pl-[34px] ${folded}`}>
              {FINANCE_PAGES.map((x) => (
                <Link
                  key={x.href}
                  href={x.href}
                  className={`flex min-h-7 items-center rounded-sm px-2.5 text-[13px] ${pathname === x.href ? "bg-accent-soft font-semibold" : "font-medium"}`}
                >
                  {x.label}
                </Link>
              ))}
            </div>
          )}
        </>
      )}
      {meals && (
        <>
          <div className="group relative">
            <Link href="/meals" title="Meals" className={`${sidebarRow(pathname === "/meals")} pr-8`}>
              <ListIcon list="meals" size={MENU_ICON} />
              <span className={`flex-1 ${folded}`}>Meals</span>
            </Link>
            {/* Its screens fold under it, like Finance's. */}
            <button
              type="button"
              aria-label={mealsOpen ? "Hide Meals pages" : "Show Meals pages"}
              aria-expanded={mealsOpen}
              onClick={() => setMealsOpen((o) => !o)}
              className={`absolute top-1/2 right-1 flex size-7 -translate-y-1/2 items-center justify-center rounded-pill text-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100 ${folded}`}
            >
              <ChevronDown className={`size-[11px] transition-transform ${mealsOpen ? "" : "-rotate-90"}`} />
            </button>
          </div>
          {mealsOpen && (
            <div className={`flex flex-col gap-px pl-[34px] ${folded}`}>
              {MEALS_PAGES.map((x) => (
                <Link
                  key={x.href}
                  href={x.href}
                  className={`flex min-h-7 items-center rounded-sm px-2.5 text-[13px] ${pathname === x.href ? "bg-accent-soft font-semibold" : "font-medium"}`}
                >
                  {x.label}
                </Link>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

export const FINANCE_PAGES = [
  { href: "/finance", label: "Overview" },
  { href: "/finance/paychecks", label: "Paychecks" },
  { href: "/finance/bills", label: "Bills" },
  { href: "/finance/debts", label: "Cards & Debts" },
  { href: "/finance/spending", label: "Spending" },
  { href: "/finance/savings", label: "Savings" },
  { href: "/finance/settings", label: "Settings" },
] as const;

/** One project under its Area in the computer menu: a progress pie, the title, and its due date. */
export function SidebarProject({ card, items, active }: { card: Card; items: Item[]; active: boolean }) {
  const steps = stepsFor(items, card.id);
  const fraction = steps.length ? steps.filter((s) => s.done).length / steps.length : 0;
  const days = card.due_date ? daysFromToday(card.due_date) : null;
  return (
    <Link
      // Opens beside its Area's list in two panes (the menu is computer-only).
      href={projectPaneHref(card)}
      title={card.title}
      // Lined up under its Area's emoji and the list icons, like Things (no indent).
      className={`flex min-h-[27px] items-center gap-[9px] rounded-sm pr-2 pl-[9.5px] text-(length:--fs-md) font-medium capitalize ${active ? "bg-accent-soft" : ""}`}
    >
      <Pie fraction={fraction} late={days !== null && days < 0} size={16} />
      <span className="min-w-0 flex-1 truncate">{card.title}</span>
      {days !== null &&
        (days < 0 ? (
          <span className="rounded-pill bg-err px-1.5 text-[11px] font-semibold text-accent-ink normal-case">{-days}d late</span>
        ) : (
          <span className={`text-[12px] normal-case ${days < 7 ? "font-semibold text-warn" : "text-muted"}`}>{shortDate(card.due_date!)}</span>
        ))}
    </Link>
  );
}
