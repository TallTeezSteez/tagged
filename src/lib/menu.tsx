"use client";

import { useMemo } from "react";
import { useBoards, type UserBoard } from "@/lib/boards";
import { useIsOwner } from "@/lib/use-is-owner";
import { useMode } from "@/lib/mode";
import { useShowCalendar, useStore } from "@/lib/store";
import type { MenuLayout } from "@/lib/types";

// The menu (computer sidebar, tablet rail, and the phone's Menu page): the built-in pages
// plus your own boards, in your own order, minus what you hid (Edit menu, the pencil). A board can
// also be pinned to the phone's bottom bar. The layout is
// saved to your account (user_settings.menu_layout), so each of you has your own.

export type MenuItemId = string; // "projects" | "maintenance" | "calendar" | "work" | "board:<id>"

export type MenuEntry = {
  id: MenuItemId;
  label: string;
  href: string;
  board?: UserBoard;
};

const PERSONAL: MenuEntry[] = [
  { id: "projects", label: "Projects", href: "/projects" },
  { id: "maintenance", label: "Upkeep", href: "/maintenance" },
  { id: "calendar", label: "Calendar", href: "/calendar" },
];

/** Sorts by your saved order; anything not in it yet keeps its default place after. */
function ordered<T extends { id: string }>(list: T[], order: string[]) {
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i === -1 ? order.length : i;
  };
  return list.map((x, i) => ({ x, i })).sort((a, b) => rank(a.x.id) - rank(b.x.id) || a.i - b.i).map((v) => v.x);
}

export function useMenu() {
  const { mine, actions } = useStore();
  const isOwner = useIsOwner();
  const { mode } = useMode();
  const { boards } = useBoards();
  const showCalendar = useShowCalendar();

  const saved = mine.menu_layout;
  return useMemo(() => {
    const layout: MenuLayout = saved ?? { order: [], hidden: [] };
    // the owner's Work mode swaps the family pages for the Work board.
    const pages: MenuEntry[] = [
      ...(isOwner && mode === "work"
        ? [{ id: "work", label: "Projects", href: "/work" }, ...PERSONAL.filter((p) => showCalendar && p.id === "calendar")]
        : PERSONAL.filter((p) => showCalendar || p.id !== "calendar")),
    ];
    const mine = boards
      .filter((b) => (isOwner ? b.mode === mode : b.mode === "personal"))
      .map((b) => ({ id: `board:${b.id}`, label: b.name, href: `/boards/${b.id}`, board: b }));
    const orderedPages = ordered(pages, layout.order);
    const orderedBoards = ordered(mine, layout.order);
    const hidden = new Set(layout.hidden);
    const pinnedIds = layout.pinned ?? [];
    const pinned = new Set(pinnedIds);
    const visiblePages = orderedPages.filter((p) => !hidden.has(p.id));
    const pinnedBoards = orderedBoards.filter((b) => pinned.has(b.id));
    /** The phone bar holds 6 tabs at most: your pages, pinned boards, and Menu. */
    const pinRoom = Math.max(0, 5 - visiblePages.length);
    return {
      /** Everything, hidden included (for Edit menu). */
      pages: orderedPages,
      boards: orderedBoards,
      hidden,
      /** What the menu shows. */
      visiblePages,
      visibleBoards: orderedBoards.filter((p) => !hidden.has(p.id)),
      /** Boards pinned to the phone's bottom bar (in menu order), up to the room the bar has. */
      pinned,
      pinnedBoards: pinnedBoards.slice(0, pinRoom),
      /** True when no more boards fit on the bar. */
      barFull: pinnedBoards.length >= pinRoom,
      togglePin(id: string) {
        // Drop pins for boards that no longer exist while saving.
        const known = pinnedIds.filter((p) => orderedBoards.some((b) => b.id === p));
        const next = pinned.has(id) ? known.filter((p) => p !== id) : [...known, id];
        actions.setMenuLayout({ order: layout.order, hidden: layout.hidden, pinned: next });
      },
      /** Saves the new order of one group (pages or boards), keeping the other group's place. */
      move(group: MenuEntry[], id: string, by: -1 | 1) {
        const ids = group.map((g) => g.id);
        const i = ids.indexOf(id);
        const j = i + by;
        if (i === -1 || j < 0 || j >= ids.length) return;
        [ids[i], ids[j]] = [ids[j], ids[i]];
        // Put the group's new order back into the spots the group already held in the saved
        // order. Items that aren't shown in this mode (Work's page in Personal, the other
        // mode's boards) keep exactly the spot they had, so reordering here never moves them.
        // The saved order can be empty or missing the other mode's pages, so seed it with every
        // page of both modes (and all your boards) in default order before placing the group.
        const all = [
          ...(isOwner ? ["work"] : []),
          ...PERSONAL.map((p) => p.id),
          ...boards.filter((b) => isOwner || b.mode === "personal").map((b) => `board:${b.id}`),
        ];
        const seeded = [...layout.order, ...all.filter((x) => !layout.order.includes(x))];
        const next = [...seeded, ...ids.filter((x) => !seeded.includes(x))];
        let n = 0;
        const order = next.map((o) => (ids.includes(o) ? ids[n++] : o));
        actions.setMenuLayout({ order, hidden: layout.hidden, pinned: layout.pinned });
      },
      toggle(id: string) {
        const next = hidden.has(id) ? layout.hidden.filter((h) => h !== id) : [...layout.hidden, id];
        actions.setMenuLayout({ order: layout.order, hidden: next, pinned: layout.pinned });
      },
      reset() {
        actions.setMenuLayout(null);
      },
    };
  }, [boards, isOwner, mode, saved, actions, showCalendar]);
}
