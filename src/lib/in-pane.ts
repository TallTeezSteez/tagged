"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useCallback } from "react";
import { useIsDesktop } from "@/components/card/window";
import { useStore } from "@/lib/store";
import type { Card } from "@/lib/types";

/** True inside the list's side pane (two panes): the project page drops its own page frame and bottom toolbar. */
export const InPane = createContext(false);

/** The lists that open a project in the side pane (an Area page is "area"). */
export const PANE_LISTS = ["inbox", "today", "upcoming", "anytime", "someday", "logbook", "area"];

/** An Inbox capture in the pane is `?pane=in:<id>`, a project `?pane=<id>`. */
export const INBOX_PANE = "in:";
/** An Area to-do in the pane is `?pane=todo:<id>` (2026-11-12). */
export const TODO_PANE = "todo:";
/** A project's step, a maintenance item and a chore open in the pane too (2026-11-14):
 *  `?pane=step:<id>`, `?pane=maint:<id>`, `?pane=chore:<id>`. */
export const STEP_PANE = "step:";
export const MAINT_PANE = "maint:";
export const CHORE_PANE = "chore:";

/**
 * Where a project opens on a computer when it isn't opened from one of the pane lists
 * (the menu, Quick Find, Home, the Matrix, a link): beside the list it belongs to.
 * Archived → the Archive, done → the Logbook, in an Area → that Area's page,
 * Someday → Someday, else Anytime.
 */
export function projectPaneHref(card: Pick<Card, "id" | "archived_at" | "status" | "folder_id">) {
  if (card.archived_at) return `/archive?pane=${card.id}`;
  if (card.status === "done") return `/projects?l=logbook&pane=${card.id}`;
  if (card.folder_id) return `/projects?l=area&f=${card.folder_id}&pane=${card.id}`;
  if (card.status === "someday") return `/projects?l=someday&pane=${card.id}`;
  return `/projects?l=anytime&pane=${card.id}`;
}

/** Opens a project from a list: in the side pane on a computer, else its page. */
export function useOpenProject() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const desktop = useIsDesktop();
  const { cards } = useStore();
  return useCallback(
    (id: string) => {
      const list = params.get("l") ?? (params.get("f") ? "area" : "");
      if (desktop && (path === "/projects" || path === "/tagged3-gallery") && PANE_LISTS.includes(list)) {
        const q = new URLSearchParams(params.toString());
        q.set("pane", id);
        router.push(`${path}?${q}`, { scroll: false });
        return;
      }
      const card = cards.find((c) => c.id === id);
      if (desktop && card && path !== "/tagged3-gallery") router.push(projectPaneHref(card));
      else router.push(`/projects/${id}`);
    },
    [router, path, params, desktop, cards],
  );
}

/** The address without ?pane=, for ✕. */
export function useClosePane() {
  const params = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  return () => {
    const q = new URLSearchParams(params.toString());
    q.delete("pane");
    router.push(`${path}${q.toString() ? `?${q}` : ""}`, { scroll: false });
  };
}

/** True where a project opens in the side pane with one click: a pane list on a computer. */
export function usePaneSingle() {
  const path = usePathname();
  const params = useSearchParams();
  const desktop = useIsDesktop();
  const list = params.get("l") ?? (params.get("f") ? "area" : "");
  return desktop && (path === "/projects" || path === "/tagged3-gallery") && PANE_LISTS.includes(list);
}

/** Opens something in the side pane by its pane value (`todo:<id>`, `step:<id>`, …). Only
 *  call where usePaneSingle is true. */
export function useOpenInPane() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return useCallback(
    (value: string) => {
      const q = new URLSearchParams(params.toString());
      q.set("pane", value);
      router.push(`${path}?${q}`, { scroll: false });
    },
    [router, path, params],
  );
}

/** Opens an Area to-do in the side pane (only call where usePaneSingle is true). */
export function useOpenTodoPane() {
  const open = useOpenInPane();
  return useCallback((id: string) => open(`${TODO_PANE}${id}`), [open]);
}

/** Whether something is open on the right (by its pane value: a project id, `todo:<id>`,
 *  `step:<id>`, `maint:<id>`, `chore:<id>`, `in:<id>`, or a Work card's `c`). Its row stays
 *  highlighted like a picked project while it's open. */
export function usePaneIs() {
  const params = useSearchParams();
  const pane = params.get("pane");
  const card = params.get("c");
  return (value: string) => pane === value || card === value;
}
