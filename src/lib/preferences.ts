"use client";

import { useSyncExternalStore } from "react";
import { GLASS_KEY, LOOK_BAR, LOOK_FRAME, LOOKS, THEME_KEY, TRANSPARENCY_DEFAULT, TRANSPARENCY_MAX, type Look } from "@/lib/boot-scripts";

// The look is per device: one of the shared theme's four (Mocha, Latte, Dark, Black; see
// theme/README.md), or "system", which is Latte when the device is light and Mocha when it's dark.
// It goes on <html data-theme>; the <head> script in boot-scripts.ts does the same before the page
// draws. The keys and that script live in boot-scripts.ts, which isn't "use client", so the server
// component layout.tsx can import them directly.
export type Theme = "system" | Look;

export { TRANSPARENCY_MAX };
const listeners = new Set<() => void>();

/** The look a saved choice means right now. */
export function resolveLook(theme: Theme): Look {
  if (theme === "system") return matchMedia("(prefers-color-scheme: light)").matches ? "latte" : "mocha";
  return theme;
}

/** The Windows desktop app (desktop/): the only place Window transparency does anything. */
export const isDesktopApp = () => typeof navigator !== "undefined" && /TaggedDesktop/.test(navigator.userAgent);

type DesktopBridge = {
  theme: (dark: boolean) => void;
  glass?: (percent: number) => void;
  /** The title bar's color and its buttons' color (app 1.0.4 and up; older ones skip it). */
  titlebar?: (color: string, symbol: string) => void;
  checkForUpdates?: () => Promise<UpdateStatus>;
  setAutoUpdate?: (on: boolean) => void;
  getAutoUpdate?: () => Promise<boolean>;
  restartToUpdate?: () => void;
  onUpdateStatus?: (cb: (s: UpdateStatus) => void) => () => void;
  version?: string;
};
export type UpdateStatus = { state: "idle" | "checking" | "none" | "downloading" | "ready" | "error"; version?: string; percent?: number; message?: string };
export const desktop = (): DesktopBridge | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { taggedDesktop?: DesktopBridge }).taggedDesktop;

function read(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    // "light" is what Latte was called before the shared theme.
    if (saved === "light") return "latte";
    return saved === "system" || (LOOKS as readonly string[]).includes(saved ?? "") ? (saved as Theme) : "mocha";
  } catch {
    return "mocha";
  }
}

/** Puts a look on the page: <html data-theme>, the phone's top bar color, the desktop window. */
function applyLook(theme: Theme) {
  const look = resolveLook(theme);
  document.documentElement.dataset.theme = look;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", LOOK_BAR[look]);
  // The desktop app's window glass and buttons follow the look.
  desktop()?.theme(look !== "latte");
}

/** A saved transparency as a whole percent from 0 to TRANSPARENCY_MAX; anything else is 0. */
export function cleanTransparency(v: unknown): number {
  const n = typeof v === "string" ? parseInt(v, 10) : v;
  return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(TRANSPARENCY_MAX, Math.round(n))) : 0;
}
function readGlass(): number {
  try {
    return cleanTransparency(localStorage.getItem(GLASS_KEY) ?? TRANSPARENCY_DEFAULT);
  } catch {
    return 0;
  }
}

/** Puts the page and the desktop window's glass in step: see-through only in the desktop app, in a
 * dark look (the theme turns glass off in Latte) and above 0%. Windows' own Transparency effects
 * switch is ignored, like Updraft. */
function applyGlass(theme: Theme, percent: number) {
  if (!isDesktopApp()) return;
  const root = document.documentElement;
  const on = resolveLook(theme) !== "latte" && percent > 0;
  root.style.setProperty("--t", `${percent}%`);
  if (on) root.dataset.glass = "on";
  else delete root.dataset.glass;
  desktop()?.glass?.(on ? percent : 0);
  // The app's own title bar: see-through with the glass, else the look's ground (2026-11-16).
  const frame = LOOK_FRAME[resolveLook(theme)];
  desktop()?.titlebar?.(on ? "#00000000" : frame.ground, frame.ink);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, read, () => "mocha" as Theme);

  return {
    theme,
    setTheme(next: Theme) {
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // Storage blocked (private browsing): still applies until the page reloads.
      }
      applyLook(next);
      // The theme turns glass off in Latte, so the glass follows the look.
      applyGlass(next, readGlass());
      listeners.forEach((l) => l());
    },
  };
}

/** Window transparency (desktop app, dark looks): 0% to 40%, saved on this device. */
export function useGlass() {
  const percent = useSyncExternalStore(subscribe, readGlass, () => 0);
  return {
    percent,
    setPercent(next: number) {
      const v = cleanTransparency(next);
      try {
        localStorage.setItem(GLASS_KEY, String(v));
      } catch {
        // Storage blocked: still applies until the page reloads.
      }
      applyGlass(read(), v);
      listeners.forEach((l) => l());
    },
  };
}
