// No "use client" here on purpose: layout.tsx (a server component) reads these
// strings directly. preferences.ts and panels.ts are "use client", so a server
// component importing values from them gets client-reference stubs instead of
// the real strings (Next.js throws "Attempted to call ... from the server").
// This module holds the storage keys and the two pre-paint <head> scripts so
// there's one source of truth, and layout.tsx can import them safely.
import tokens from "../../theme/tokens.json";

export const THEME_KEY = "tagged.theme";
// Window transparency, 0 to 40 (percent), desktop app only (Settings → Look → Appearance).
export const GLASS_KEY = "tagged.glass";
/** Most see-through the window gets, so text stays easy to read. */
export const TRANSPARENCY_MAX = 80;
/** Window transparency on a device that never picked one. */
export const TRANSPARENCY_DEFAULT = 40;

/** The shared theme's four looks (theme/README.md). "system" is Latte by day and Mocha by night. */
export const LOOKS = ["mocha", "latte", "dark", "black"] as const;
export type Look = (typeof LOOKS)[number];
/** Each look's panel color from the theme's data file, for the phone's top bar (a meta tag can't read CSS). */
export const LOOK_BAR: Record<Look, string> = {
  mocha: tokens.mocha.panel,
  latte: tokens.latte.panel,
  dark: tokens.dark.panel,
  black: tokens.black.panel,
};

/** The desktop app's title bar in each look (2026-11-16): the window's ground, so the bar
 *  disappears, and the look's ink for the close, minimize and maximize buttons. */
export const LOOK_FRAME: Record<Look, { ground: string; ink: string }> = {
  mocha: { ground: tokens.mocha.ground, ink: tokens.mocha.ink },
  latte: { ground: tokens.latte.ground, ink: tokens.latte.ink },
  dark: { ground: tokens.dark.ground, ink: tokens.dark.ink },
  black: { ground: tokens.black.ground, ink: tokens.black.ink },
};

// The computer menu's width in px when dragged wider or narrower (per device).
// v2 (2026-10-23): a fresh start at Things' width, dropping widths dragged before.
export const MENU_WIDTH_KEY = "tagged.menu.width.v2";

export type Panel = "menu" | "duesoon";

export const PANEL_KEYS: Record<Panel, string> = {
  menu: "tagged.menu.collapsed",
  duesoon: "tagged.duesoon.collapsed",
};

/** Runs in <head> before first paint: puts the saved look on <html data-theme> (Mocha until another
 * is picked; an old saved "light" is Latte; "system" follows the device), the phone's top bar color,
 * and in the desktop app the window transparency. Keep it tiny and dependency-free. */
export const applyPreferencesScript = `try{var r=document.documentElement,t=localStorage.getItem("${THEME_KEY}")||"mocha";if(t==="light")t="latte";if(t==="system")t=matchMedia("(prefers-color-scheme: light)").matches?"latte":"mocha";if(${JSON.stringify(LOOKS)}.indexOf(t)<0)t="mocha";r.dataset.theme=t;var b=${JSON.stringify(LOOK_BAR)}[t],m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",b);if(/TaggedDesktop/.test(navigator.userAgent)){r.dataset.native="1";var p=Math.max(0,Math.min(${TRANSPARENCY_MAX},parseInt(localStorage.getItem("${GLASS_KEY}")??"${TRANSPARENCY_DEFAULT}",10)||0)),o=t!=="latte"&&p>0;r.style.setProperty("--t",p+"%");if(o)r.dataset.glass="on";var k=window.taggedDesktop;if(k){k.theme(t!=="latte");if(k.glass)k.glass(o?p:0);var f=${JSON.stringify(LOOK_FRAME)}[t];if(k.titlebar)k.titlebar(o?"#00000000":f.ground,f.ink)}}}catch(e){}`;

/** Runs in <head> before first paint. Keep it tiny and dependency-free. */
export const applyPanelsScript = `try{var d=document.documentElement.dataset;${Object.entries(
  PANEL_KEYS,
)
  .map(([p, k]) => `if(localStorage.getItem("${k}"))d.${p}="collapsed";`)
  .join("")}var w=localStorage.getItem("${MENU_WIDTH_KEY}");if(w)document.documentElement.style.setProperty("--side-w-user",w+"px")}catch(e){}`;
