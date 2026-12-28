"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useIsOwner } from "@/lib/use-is-owner";
import { useMode } from "@/lib/mode";

export type Shortcut = { keys: string[]; label: string; ownerOnly?: boolean };

/** Every shortcut, in the order the help window lists them. */
export const SHORTCUTS: Shortcut[] = [
  { keys: ["g", "p"], label: "Go to Projects" },
  { keys: ["g", "m"], label: "Go to Upkeep" },
  { keys: ["g", "c"], label: "Go to Calendar" },
  { keys: ["g", "w"], label: "Go to Work Projects", ownerOnly: true },
  { keys: ["m"], label: "Switch Personal | Work mode", ownerOnly: true },
  { keys: ["n"], label: "New card, event or item on this page" },
  { keys: ["/"], label: "Search cards (Work)", ownerOnly: true },
  { keys: ["⌘S"], label: "When… (the picked row)" },
  { keys: ["⇧⌘M"], label: "Move… (the picked row)" },
  { keys: ["⇧⌘T"], label: "Categories… (the picked project)" },
  { keys: ["⇧⌘D"], label: "Deadline… (the picked project)" },
  { keys: ["⌘K"], label: "Complete the picked row" },
  { keys: ["⇧⌘R"], label: "Repeat… (the picked project)" },
  { keys: ["⌘D"], label: "Duplicate the picked row" },
  { keys: ["⌘L"], label: "Show in Area / Project" },
  { keys: ["⌫"], label: "Delete the picked row" },
  { keys: ["⌥⌘N"], label: "New Project (in an Area)" },
  { keys: ["⇧⌘N"], label: "New Heading (in a project)" },
  { keys: ["⌘F"], label: "Quick Find" },
  { keys: ["⌘/"], label: "Hide or show the menu" },
  { keys: ["?"], label: "Show this list" },
  { keys: ["Esc"], label: "Close this list" },
];

const GO: Record<string, { href: string; ownerOnly?: boolean }> = {
  p: { href: "/projects" },
  m: { href: "/maintenance" },
  c: { href: "/calendar" },
  w: { href: "/work", ownerOnly: true },
};

const CHORD_MS = 1500;

function typing(el: EventTarget | null) {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

function visible(el: HTMLElement) {
  return el.getClientRects().length > 0;
}

/** Computer keyboard shortcuts for the whole app. Returns the help window's open state. */
export function useShortcuts() {
  const router = useRouter();
  const isOwner = useIsOwner();
  const { toggle: toggleMode } = useMode();
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    // Touch phones and tablets have no keyboard to speak of.
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let chordAt = 0;

    /** Things' ⌘ shortcuts that aren't about one row (the row ones live in row-menu.tsx). */
    function onModKey(e: KeyboardEvent) {
      const press = (name: string) => {
        const btn = [...document.querySelectorAll<HTMLElement>(`[data-shortcut="${name}"]`)].find(visible);
        if (!btn) return false;
        e.preventDefault();
        btn.click();
        return true;
      };
      if (e.code === "KeyF" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        if (!press("find")) document.getElementById("quick-find-input")?.focus();
      } else if (e.code === "Slash" && !e.shiftKey && !e.altKey) press("fold-menu");
      else if (e.code === "KeyN" && e.altKey && !e.shiftKey) press("new-project");
      else if (e.code === "KeyN" && e.shiftKey && !e.altKey) press("new-heading");
    }

    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && !e.repeat) {
        if (!typing(e.target) && !document.querySelector('[role="dialog"]')) onModKey(e);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key === "Escape") {
        setHelpOpen(false);
        return;
      }
      if (typing(e.target)) return;
      // A card or sheet is open: leave the keys alone (the help window itself doesn't count).
      if (document.querySelector('[role="dialog"]:not([data-shortcuts-help])')) return;

      const key = e.key;
      const inChord = Date.now() - chordAt < CHORD_MS;
      chordAt = 0;

      if (inChord) {
        const go = GO[key.toLowerCase()];
        if (go && (!go.ownerOnly || isOwner)) {
          e.preventDefault();
          setHelpOpen(false);
          router.push(go.href);
        }
        return;
      }
      if (key === "g") {
        chordAt = Date.now();
      } else if (key === "m") {
        if (!isOwner) return;
        e.preventDefault();
        setHelpOpen(false);
        toggleMode();
      } else if (key === "?") {
        e.preventDefault();
        setHelpOpen((v) => !v);
      } else if (key === "n") {
        const btn = [...document.querySelectorAll<HTMLElement>('[data-shortcut="new"]')].find(visible);
        if (btn) {
          e.preventDefault();
          btn.click();
        }
      } else if (key === "/") {
        const btn = [...document.querySelectorAll<HTMLElement>('[data-shortcut="search"]')].find(visible);
        if (!btn) return;
        e.preventDefault();
        if (btn.getAttribute("aria-pressed") === "true") {
          // Search is already open: put the cursor back in its box.
          document.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
        } else {
          btn.click();
        }
      }
    }

    window.addEventListener("keydown", onKey);
    // The app bar's ? menu → Keyboard shortcuts.
    const openHelp = () => setHelpOpen(true);
    window.addEventListener("tagged:shortcuts", openHelp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("tagged:shortcuts", openHelp);
    };
  }, [router, isOwner, toggleMode]);

  return { helpOpen, closeHelp: () => setHelpOpen(false) };
}
