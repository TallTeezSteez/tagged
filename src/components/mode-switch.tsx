"use client";

// The Personal | Work switch: a small lens pill at the top
// of each phone page, and on the computer menu and tablet rail the Tagged logo itself opens a
// Personal / Work dropdown. the owner's login only.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMode, type Mode } from "@/lib/mode";
import { BriefcaseIcon, HomeIcon } from "./icons";

const name = (m: Mode) => (m === "work" ? "Work" : "Personal");
export const ModeIcon = ({ mode, className = "size-5" }: { mode: Mode; className?: string }) =>
  mode === "work" ? <BriefcaseIcon className={className} /> : <HomeIcon className={className} />;

/** Phone: shows the current mode and flips it. */
export function ModePill({ className = "" }: { className?: string }) {
  const { mode, toggle, canSwitch } = useMode();
  if (!canSwitch) return null;
  const next: Mode = mode === "work" ? "personal" : "work";
  return (
    <button
      type="button"
      aria-label={`${name(mode)} mode. Switch to ${name(next)}`}
      onClick={toggle}
      className={`bg-surface/50 border border-line-soft flex h-11 items-center gap-1.5 rounded-md pr-3.5 pl-3 text-[13px] font-semibold ${className}`}
    >
      <span className="text-accent">
        <ModeIcon mode={mode} className="size-[18px]" />
      </span>
      {name(mode)}
      <span aria-hidden className="text-muted">⇄</span>
    </button>
  );
}

/**
 * Phone Menu tab: a Personal | Work segmented switch at the top, so the mode is always one
 * tap away (the Lists layout's Home has no mode pill). the owner's login only.
 */
export function ModeSegment({ className = "" }: { className?: string }) {
  const { mode, setMode, canSwitch } = useMode();
  if (!canSwitch) return null;
  return (
    <div role="group" aria-label="Mode" className={`segmented ${className}`} style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
      {(["personal", "work"] as const).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={m === mode}
          onClick={() => m !== mode && setMode(m)}
          className={`flex h-9 items-center justify-center gap-1.5 rounded-sm text-[15px] ${m === mode ? "on" : "font-semibold"}`}
        >
          <ModeIcon mode={m} className="size-4" />
          {name(m)}
        </button>
      ))}
    </div>
  );
}

/**
 * The Tagged logo as a menu button (computer menu and tablet rail, the owner's login only):
 * tapping it drops down Personal and Work, with the current one checked. For anyone else
 * it's just the logo. The list is placed with `fixed` from the logo's position, so the
 * scrolling menu panel can't clip it, even when the menu is folded.
 */
export function LogoModeMenu({
  logo,
  showChevron = true,
  up = false,
  label,
}: {
  logo: React.ReactNode;
  showChevron?: boolean;
  /** Opens upward, for a button at the bottom of the computer menu. */
  up?: boolean;
  /** The button's label, when it isn't the Tagged logo. */
  label?: string;
}) {
  const { mode, setMode, canSwitch } = useMode();
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ top?: number; bottom?: number; left: number; compact: boolean } | null>(null);

  useEffect(() => {
    if (!at) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      setAt(null);
    };
    document.addEventListener("keydown", close);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("keydown", close);
      window.removeEventListener("resize", close);
    };
  }, [at]);

  if (!canSwitch) return <>{logo}</>;

  const open = () => {
    const r = button.current?.getBoundingClientRect();
    if (!r) return;
    // The folded menu and the tablet rail are narrow: there the list is icons only, centered
    // under the logo so it lines up with the rest of the folded menu.
    const compact = (!showChevron && !up) || !!button.current?.closest('[data-menu="collapsed"]');
    // Centered on the folded menu's glass panel (or the tablet rail), not on the logo button,
    // whose box can be wider than the mark you see.
    const box = (button.current?.closest("aside") ?? button.current)?.getBoundingClientRect() ?? r;
    const left = compact ? Math.max(8, box.left + box.width / 2 - 32) : Math.max(8, r.left);
    setAt(up ? { bottom: window.innerHeight - r.top + 8, left, compact } : { top: r.bottom + 8, left, compact });
  };
  const pick = (m: Mode) => {
    setAt(null);
    if (m !== mode) setMode(m);
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!at}
        aria-label={label ?? `Tagged, ${name(mode)} mode. Switch mode`}
        title={label ?? `${name(mode)} mode`}
        onClick={() => (at ? setAt(null) : open())}
        className="flex min-w-0 items-center gap-1.5 rounded-lg text-left"
      >
        {logo}
        {showChevron && (
          <span className="flex shrink-0 items-center text-muted menu-collapsed:hidden">
            <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        )}
      </button>
      {at &&
        // Drawn on the page itself (not inside the menu): the menu's frosted glass would make
        // `fixed` measure from the panel's corner, which pushed the list off center.
        createPortal(
        <>
          <button type="button" aria-label="Close mode menu" className="bare fixed inset-0 z-[59] cursor-default" onClick={() => setAt(null)} />
          <div
            role="menu"
            style={{ top: at.top, bottom: at.bottom, left: at.left }}
            className={`menu flex flex-col gap-1 ${at.compact ? "w-16 min-w-0 items-center" : "w-52"}`}
          >
            {(["personal", "work"] as const).map((m) => {
              const on = m === mode;
              return (
                <button
                  key={m}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  onClick={() => pick(m)}
                  aria-label={at.compact ? name(m) : undefined}
                  title={at.compact ? name(m) : undefined}
                  className={`${at.compact ? "justify-center px-0" : ""} ${on ? "on" : ""}`}
                >
                  <span className={on ? "text-accent" : "text-muted"}>
                    <ModeIcon mode={m} className="size-[18px]" />
                  </span>
                  {!at.compact && <span className="flex-1">{name(m)}</span>}
                  {on && !at.compact && (
                    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
        </>,
          document.body,
        )}
    </>
  );
}

/** A plain list row that flips to the other mode, at the bottom of the phone Home (and Work
 *  Home). Only for the owner's login, like every way into Work mode. */
export function ModeRow() {
  const { mode, setMode, canSwitch } = useMode();
  if (!canSwitch) return null;
  const next = mode === "work" ? "personal" : "work";
  return (
    <>
      <hr className="mx-1 mt-5 border-0 border-t border-line-soft" />
      <button type="button" onClick={() => setMode(next)} className="mt-2 flex h-11 w-full items-center gap-3.5 px-1 text-left">
        <span className="flex w-7 shrink-0 justify-center text-muted">
          <ModeIcon mode={next} className="size-[22px]" />
        </span>
        <span className="on-bg min-w-0 flex-1 truncate text-[17px]">{next === "work" ? "Work" : "Personal"}</span>
      </button>
    </>
  );
}
