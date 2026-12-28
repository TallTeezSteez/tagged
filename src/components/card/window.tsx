"use client";

import { Scrim } from "@/components/scrim";
// The open card and step page window: a sheet over the board on a
// phone, a centered window on a computer. Plus the small shared pieces inside it.

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { AutoTextarea } from "@/components/auto-textarea";
import { CheckIcon, MoreIcon } from "@/components/icons";

/** Computer layout (two columns, no tabs) from 1024px wide. */
const DESKTOP = "(min-width: 1024px)";

export function useIsDesktop() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(DESKTOP);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(DESKTOP).matches,
    () => false,
  );
}

export function CardWindow({
  label,
  onClose,
  children,
  narrow = false,
}: {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
  /** On a computer, a narrower window that's only as tall as it needs to be (the
   * Maintenance item window) instead of the open card's full size. */
  narrow?: boolean;
}) {
  // The theme's scrim: a press outside or Escape closes it, and the board behind holds still.
  return (
    <Scrim onClose={onClose} className="own flex items-end justify-center lg:items-center lg:p-8">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`dialog h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top)))] w-full max-w-none rounded-b-none lg:rounded-lg ${
          narrow ? "lg:h-auto lg:max-h-[min(92dvh,920px)] lg:max-w-[860px]" : "lg:h-[min(92dvh,920px)] lg:max-w-[1040px]"
        }`}
      >
        <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-pill bg-ink/15 lg:hidden" />
        {children}
      </div>
    </Scrim>
  );
}

/** A round neutral glass button (close, ⋯, arrows), 44px so it's easy to tap. */
export function GlassButton({
  label,
  onClick,
  children,
  className = "",
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`iconbtn size-11 shrink-0 ${className}`}
    >
      {children}
    </button>
  );
}

/** "CHECKLIST ·········· 3 of 7" */
export function SectionLabel({
  children,
  count,
  className = "",
}: {
  children: React.ReactNode;
  count?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`mt-6 mb-2 flex items-baseline justify-between px-1 ${className}`}>
      <h2 className="text-[12px] font-semibold tracking-[0.08em] text-muted uppercase">{children}</h2>
      {count !== undefined && <span className="text-[12px] font-semibold text-ink/80">{count}</span>}
    </div>
  );
}

/** A glass check circle that turns green when done. The tap target is 44px whatever it looks like. */
export function DoneCircle({
  done,
  onToggle,
  label,
  size = 28,
  square = false,
}: {
  done: boolean;
  onToggle: () => void;
  label: string;
  size?: number;
  /** A square checkbox instead of a circle (the Shopping list). */
  square?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      style={{ margin: -(44 - size) / 2 }}
      className="flex size-11 shrink-0 items-center justify-center"
    >
      <span
        style={{ width: size, height: size }}
        className={`flex items-center justify-center ${square ? "rounded-sm" : "rounded-pill"} transition-colors ${
          done
            ? "bg-ok text-accent-ink"
            : "border-[1.5px] border-ink/35 bg-panel"
        }`}
      >
        {done && <CheckIcon className={size >= 28 ? "size-4" : "size-3.5"} />}
      </span>
    </button>
  );
}

/** The big title: grows to fit with no scroll bar, shown in Title Case (the saved text
 * doesn't change; it's shown as typed while you're editing it). */
export function TitleField({
  value,
  onSave,
  label,
  done = false,
}: {
  value: string;
  onSave: (title: string) => void;
  label: string;
  done?: boolean;
}) {
  return (
    <AutoTextarea
      singleLine
      ariaLabel={label}
      value={value}
      onSave={onSave}
      className={`[field-sizing:content] text-[30px] leading-[1.12] font-semibold tracking-tight not-focus:capitalize lg:text-[32px] ${
        done ? "text-muted line-through" : ""
      }`}
    />
  );
}

export type MenuItem = {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
};

/** The ⋯ button and its short menu of rare actions. */
export function MoreMenu({ items, label = "More" }: { items: MenuItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <GlassButton label={label} onClick={() => setOpen((o) => !o)}>
        <MoreIcon />
      </GlassButton>
      {open && (
        <>
          <button
            type="button"
            aria-label="Close menu"
            tabIndex={-1}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-10 cursor-default"
          />
          <div role="menu" className="menu absolute top-13 right-0 z-20 w-64">
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
                className={item.danger ? "danger" : ""}
              >
                <span className={`[&_svg]:size-4 ${item.danger ? "" : "text-muted"}`}>{item.icon}</span>
                {item.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export type Tab<T extends string> = {
  value: T;
  label: string;
  icon: React.ReactNode;
  badge?: number;
};

/** True when a touch started somewhere a sideways swipe means something else: a text
 * field, a row that scrolls sideways, or anything marked `data-no-swipe`. */
function swipeBlocked(target: EventTarget | null, root: Element) {
  let el = target instanceof Element ? target : null;
  for (; el && el !== root; el = el.parentElement) {
    if (el.matches("[data-no-swipe]")) return true;
    // A text box only keeps the swipe while you're typing in it (to move the cursor or select
    // text). The Notes tab is mostly its text box, so blocking it always left Notes "stuck".
    if (el.matches("input, textarea, select, [contenteditable=true]") && el.contains(document.activeElement)) return true;
    // A row that scrolls sideways keeps the swipe for itself. Only real sideways scrollers
    // count: the window's up-and-down scroller (and anything taller than it shows) doesn't,
    // or a slide still settling would block swipes and leave a tab "stuck".
    const ox = getComputedStyle(el).overflowX;
    if (
      (ox === "auto" || ox === "scroll") &&
      el.scrollWidth > el.clientWidth + 1 &&
      el.scrollHeight <= el.clientHeight + 1
    )
      return true;
  }
  return false;
}

const SLIDE_EASE = "cubic-bezier(.2,.8,.2,1)";
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** The sections on show (hidden ones have no layout box). */
const shownPanels = (root: Element) =>
  [...root.querySelectorAll<HTMLElement>(".tab-panel")].filter((el) => el.offsetParent);

/**
 * Swipe left or right across an open window (phone) to go to the next or previous tab, like
 * tapping it in the bar. The section follows the finger while you swipe (with a little give
 * at the first and last tab), then either slides on to the next tab or springs back. The
 * swipe has to start sideways within the first moment of the touch: a slow press (dragging a
 * step to reorder), an up-and-down scroll, a touch in a text box or a sideways scrolling row,
 * or a sheet open on top is left alone.
 */
function useTabSwipe<T extends string>(nav: React.RefObject<HTMLElement | null>, tabs: Tab<T>[], value: T, onChange: (tab: T) => void) {
  const latest = useRef({ tabs, value, onChange });
  useEffect(() => {
    latest.current = { tabs, value, onChange };
  });
  useEffect(() => {
    const root = nav.current?.closest<HTMLElement>('[role="dialog"]');
    if (!root) return;
    let g: { x: number; y: number; t: number; lock: "x" | null; dx: number; panels: HTMLElement[] } | null = null;

    // The window's width, measured when a swipe starts (reading it while moving the panels
    // would force the phone to re-measure the page on every finger move).
    let width = root.clientWidth || 1;
    const place = (els: HTMLElement[], x: number, animate: boolean) =>
      els.forEach((el) => {
        el.style.transition = animate ? `transform 220ms ${SLIDE_EASE}, opacity 220ms ${SLIDE_EASE}` : "none";
        el.style.transform = x ? `translateX(${x}px)` : "";
        el.style.opacity = x ? String(Math.max(0.45, 1 - Math.abs(x) / width)) : "";
        if (animate) setTimeout(() => (el.style.transition = ""), 240);
      });
    const neighbor = (dx: number) => {
      const { tabs, value } = latest.current;
      const i = tabs.findIndex((t) => t.value === value);
      return tabs[i + (dx < 0 ? 1 : -1)];
    };

    const onStart = (e: TouchEvent) => {
      g =
        e.touches.length === 1 && !document.querySelector('[role="dialog"][data-sheet]') && !swipeBlocked(e.target, root)
          ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), lock: null, dx: 0, panels: [] }
          : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!g) return;
      const dx = e.touches[0].clientX - g.x;
      const dy = e.touches[0].clientY - g.y;
      if (!g.lock) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        // Too slow to start (a held press, like dragging a step) or mostly up and down: not a swipe.
        if (Date.now() - g.t > 350 || Math.abs(dx) < Math.abs(dy) * 1.2) {
          g = null;
          return;
        }
        g.lock = "x";
        g.panels = shownPanels(root);
        width = root.clientWidth || 1;
      }
      e.preventDefault(); // a sideways swipe doesn't also scroll the page
      g.dx = dx;
      if (!reducedMotion()) place(g.panels, neighbor(dx) ? dx * 0.6 : dx * 0.15, false);
    };
    const onEnd = () => {
      if (!g || !g.lock) {
        g = null;
        return;
      }
      const { dx, t, panels } = g;
      g = null;
      const next = neighbor(dx);
      const quick = Date.now() - t < 450;
      if (next && (Math.abs(dx) > root.clientWidth * 0.28 || (quick && Math.abs(dx) > 45))) {
        // Hand the slide over to TabBar, which brings the new section in from the swipe's side.
        place(panels, 0, false);
        latest.current.onChange(next.value);
      } else {
        place(panels, 0, true); // spring back
      }
    };
    const onCancel = () => {
      if (g?.lock) place(g.panels, 0, true);
      g = null;
    };
    root.addEventListener("touchstart", onStart, { passive: true });
    root.addEventListener("touchmove", onMove, { passive: false });
    root.addEventListener("touchend", onEnd, { passive: true });
    root.addEventListener("touchcancel", onCancel, { passive: true });
    return () => {
      root.removeEventListener("touchstart", onStart);
      root.removeEventListener("touchmove", onMove);
      root.removeEventListener("touchend", onEnd);
      root.removeEventListener("touchcancel", onCancel);
    };
  }, [nav]);
}

/** The phone's bottom tab bar: frosted glass, with the chosen tab as a lens pill. Swiping
 * left or right across the window also moves between the tabs, and the new section slides in
 * from that side (any element with the `tab-panel` class). */
export function TabBar<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: Tab<T>[];
  value: T;
  onChange: (tab: T) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  // Which way the last tab change went (1 = to the right, -1 = to the left), so the new
  // section slides in from that side.
  const dir = useRef(0);
  const go = (next: T) => {
    const i = tabs.findIndex((t) => t.value === value);
    const j = tabs.findIndex((t) => t.value === next);
    dir.current = j > i ? 1 : j < i ? -1 : 0;
    onChange(next);
  };
  useTabSwipe(nav, tabs, value, go);
  useLayoutEffect(() => {
    const d = dir.current;
    dir.current = 0; // used up even when nothing moves, so a later change never slides the wrong way
    if (!d || reducedMotion()) return;
    const root = nav.current?.closest('[role="dialog"]');
    if (!root) return;
    shownPanels(root).forEach((el) => {
      el.getAnimations().forEach((a) => a.cancel());
      el.animate(
        [
          { transform: `translateX(${d * 64}px)`, opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 260, easing: SLIDE_EASE },
      );
    });
  }, [value]);
  return (
    <nav
      ref={nav}
      aria-label="Sections"
      className="bg-surface/50 border border-line-soft absolute inset-x-3 bottom-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.25rem))] z-10 flex gap-1 rounded-2xl p-1.5"
    >
      {tabs.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            aria-pressed={active}
            onClick={() => go(t.value)}
            className={`relative flex min-h-13 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold ${
              active ? "bg-accent hover:bg-accent-hover text-accent-ink" : "text-ink/70"
            }`}
          >
            <span className="relative">
              {t.icon}
              {!!t.badge && (
                <span className="absolute -top-2 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-pill bg-ink px-1 text-[10px] leading-none font-semibold text-panel">
                  {t.badge}
                </span>
              )}
            </span>
            {t.label}
          </button>
        );
      })}
    </nav>
  );
}
