"use client";

// The Personal | Work mode (the owner only, design/Work Mode Switch, option C). Personal is the
// family boards; Work is the Work board. The choice is saved on this device only. the other person is
// always in Personal and never sees the switch.
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useIsOwner } from "@/lib/use-is-owner";

export type Mode = "personal" | "work";

export const MODE_KEY = "tagged.mode";
const MODE_EVENT = "tagged:mode";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(MODE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(MODE_EVENT, onChange);
  };
}

function stored(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === "work" ? "work" : "personal";
  } catch {
    return "personal";
  }
}

// The Calendar is in both modes since 2026-11-16 (Work mode shows Work cards on it).
const PERSONAL_PAGES = ["/projects", "/maintenance", "/finance", "/meals"];

/** The current mode, a way to change it, and whether this login can (the owner only). */
export function useMode() {
  const router = useRouter();
  const pathname = usePathname();
  const isOwner = useIsOwner();
  const saved = useSyncExternalStore(subscribe, stored, () => "personal" as Mode);
  const mode: Mode = isOwner && saved === "work" ? "work" : "personal";

  const setMode = useCallback(
    (next: Mode) => {
      if (!isOwner) return;
      try {
        localStorage.setItem(MODE_KEY, next);
      } catch {
        // Not saved on this device; the switch still works until the page reloads.
      }
      window.dispatchEvent(new Event(MODE_EVENT));
      // Go back to the last page you were on in that mode.
      const last = lastPage(next);
      if (last && last.split("?")[0] !== pathname) {
        router.push(last);
        return;
      }
      // Otherwise leave a page the new mode doesn't have. Your own boards belong to a mode, so leave one for the new mode's home.
      // On a computer Personal opens on Today (there's no Home row in its menu).
      const personalHome = window.matchMedia("(min-width: 1024px)").matches ? "/projects?l=today" : "/projects";
      if (pathname.startsWith("/boards/")) router.push(next === "work" ? "/work" : personalHome);
      else if (next === "personal" && pathname.startsWith("/work")) router.push(personalHome);
      else if (next === "work" && PERSONAL_PAGES.some((p) => pathname.startsWith(p))) router.push("/work");
    },
    [isOwner, pathname, router],
  );
  const toggle = useCallback(() => setMode(mode === "work" ? "personal" : "work"), [mode, setMode]);

  return { mode, setMode, toggle, canSwitch: isOwner === true };
}

const lastKey = (mode: Mode) => `tagged.lastPage.${mode}`;
const WORK_ONLY = ["/work"];

/** The last page (with its address) you were on in a mode, if it still belongs to that mode. */
function lastPage(mode: Mode): string | null {
  try {
    const page = localStorage.getItem(lastKey(mode));
    if (!page) return null;
    const path = page.split("?")[0];
    const other = mode === "work" ? PERSONAL_PAGES : WORK_ONLY;
    return other.some((p) => path.startsWith(p)) ? null : page;
  } catch {
    return null;
  }
}

/** Remembers the page you're on for the current mode (mounted once, in the app shell). */
export function useRememberModePage() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const { mode } = useMode();
  useEffect(() => {
    // Settings and Archive are shared by both modes, so they don't count as "where you were".
    if (pathname.startsWith("/settings") || pathname.startsWith("/archive")) return;
    // Right after a switch this still shows the old mode's page; don't save it for the new one.
    if ((mode === "work" ? PERSONAL_PAGES : WORK_ONLY).some((p) => pathname.startsWith(p))) return;
    try {
      localStorage.setItem(lastKey(mode), pathname + (search ? `?${search}` : ""));
    } catch {
      // Not saved on this device; switching just uses each mode's home.
    }
  }, [pathname, search, mode]);
}
