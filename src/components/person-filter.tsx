"use client";

import { P1, P2, NAME1, NAME2, INITIAL1, INITIAL2 } from "@/lib/people";
import { useEffect, useRef, useState } from "react";
import type { Person } from "@/lib/types";

const PEOPLE = [
  { value: null, label: "All", avatars: [P1, P2] },
  { value: P1, label: NAME1, avatars: [P1] },
  { value: P2, label: NAME2, avatars: [P2] },
] as const;

/**
 * All / the owner / the other person as a lens track, each with its initial
 * as see-through glass initials (a light tint of blue for W, pink for J, both overlapped for
 * All; the owner asked 2026-10-04). The chosen one is filled with the button color. On a phone the two people show just their initial; from a tablet up, the name too.
 */
export function PersonFilter({
  value,
  onChange,
  label = "Whose cards to show",
  small = false,
  className = "",
}: {
  value: Person | null;
  onChange: (person: Person | null) => void;
  label?: string;
  /** Smaller, with every name showing (the Calendar's side column). */
  small?: boolean;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`bg-surface/50 border border-line-soft flex w-fit gap-0.5 rounded-pill p-[3px] ${className}`}>
      {PEOPLE.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.label}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={active}
            aria-label={o.label}
            className={`flex items-center justify-center rounded-pill font-semibold whitespace-nowrap transition-colors ${
              small
                ? "min-h-9 grow gap-1 py-1 pr-2.5 pl-1 text-[13px]"
                : `min-h-10 min-w-10 gap-1.5 py-1 text-[14px] ${o.value ? "px-1.5 md:pr-3.5" : "pr-3.5 pl-1.5"}`
            } ${active ? "bg-accent hover:bg-accent-hover text-accent-ink" : "text-ink/80 hover:text-ink"}`}
          >
            <GlassAvatars avatars={o.avatars} small={small} />
            <span className={o.value && !small ? "hidden md:inline" : ""}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A see-through glass initial (the person menu): a light tint of the person's color. */
function GlassAvatar({ person, overlap = false, small = false }: { person: "one" | "two"; overlap?: boolean; small?: boolean }) {
  const color = person === P1 ? "var(--person1-avatar)" : "var(--person2-avatar)";
  return (
    <span
      style={{
        background: `color-mix(in srgb, ${color} 24%, transparent)`,
        color,
        borderColor: `color-mix(in srgb, ${color} 45%, transparent)`,
      }}
      className={`flex items-center justify-center rounded-pill border font-semibold ${small ? "size-5 text-[10px]" : "size-7 text-[12px]"} backdrop-blur-sm ${
        overlap ? (small ? "-ml-2" : "-ml-2.5") : ""
      }`}
    >
      {person === P1 ? INITIAL1 : INITIAL2}
    </span>
  );
}

function GlassAvatars({ avatars, small = false }: { avatars: readonly ("one" | "two")[]; small?: boolean }) {
  return (
    <span className="flex" aria-hidden>
      {avatars.map((p, i) => (
        <GlassAvatar key={p} person={p} overlap={i > 0} small={small} />
      ))}
    </span>
  );
}

/**
 * The phone's person filter (the owner picked option A, 2026-10-04): one round lens button in the
 * header showing who's picked as see-through glass initials, which drops down Everyone / the owner /
 * the other person with the current one checked. Saves the row the full lens track used to take. Placed
 * with `fixed` from the button's position so a scrolling parent can't clip it.
 */
export function PersonMenu({
  value,
  onChange,
  label = "Whose cards to show",
  heading = "Show cards for",
  trigger,
  triggerClassName,
}: {
  value: Person | null;
  onChange: (person: Person | null) => void;
  label?: string;
  /** The small heading at the top of the menu. */
  heading?: string;
  /** What the button shows instead of the glass initials (Tagged 3's person pill). */
  trigger?: React.ReactNode;
  triggerClassName?: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const current = PEOPLE.find((o) => o.value === value) ?? PEOPLE[0];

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

  const open = () => {
    const r = button.current?.getBoundingClientRect();
    if (r) setAt({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) });
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!at}
        aria-label={`${label}: ${current.value ? current.label : "Everyone"}`}
        onClick={() => (at ? setAt(null) : open())}
        className={triggerClassName ?? "bg-surface/50 border border-line-soft flex h-11 shrink-0 items-center gap-1 rounded-md pr-2.5 pl-2"}
      >
        {trigger ?? (
          <>
            <GlassAvatars avatars={current.avatars} />
            <svg viewBox="0 0 24 24" className="size-4 text-muted" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m6 9 6 6 6-6" />
            </svg>
          </>
        )}
      </button>
      {at && (
        <>
          <button type="button" aria-label="Close" className="bare fixed inset-0 z-[59] cursor-default" onClick={() => setAt(null)} />
          <div
            role="menu"
            aria-label={label}
            style={{ top: at.top, right: at.right }}
            className="menu flex w-56 flex-col gap-0.5"
          >
            <div className="label">{heading}</div>
            {PEOPLE.map((o) => {
              const on = o.value === value;
              return (
                <button
                  key={o.label}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  onClick={() => {
                    setAt(null);
                    if (!on) onChange(o.value);
                  }}
                  className={`h-auto min-h-[var(--h-row)] py-1 ${on ? "on" : ""}`}
                >
                  <span className="w-11">
                    <GlassAvatars avatars={o.avatars} />
                  </span>
                  <span className="flex-1">{o.value ? o.label : "Everyone"}</span>
                  {on && (
                    <svg viewBox="0 0 24 24" className="size-[18px] text-accent" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
