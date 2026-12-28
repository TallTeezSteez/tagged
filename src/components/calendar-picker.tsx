"use client";

import { P1, P2, NAME1, NAME2 } from "@/lib/people";
import { useMode } from "@/lib/mode";
import Link from "next/link";
import { useState } from "react";
import { useHiddenSources } from "@/lib/calendar-filters";
import {
  calendarColor,
  calendarSource,
  personName,
  type CalendarColor,
  type LinkedCalendar,
  type Person,
} from "@/lib/types";
import { CheckIcon, PlusIcon, SlidersIcon } from "./icons";
import { Sheet } from "./sheet";
import { Switch } from "./switch";

// Which calendars show on the Calendar tab (design: Projects Calendar Restyle). Projects,
// Maintenance, and our Tagged events are calendars here too, so they can be hidden.
// What's shown is saved on this device only (useHiddenSources), like before.

type Source = { id: string; label: string; sub: string; dot: string; ring: string };
type Group = { label: string; person?: Person; sources: Source[] };

// Hollow box edges, written out in full so Tailwind finds them.
const EDGE: Record<CalendarColor, string> = {
  blue: "border-[var(--cal-blue-fg)]",
  pink: "border-[var(--cal-pink-fg)]",
  purple: "border-[var(--cal-purple-fg)]",
  teal: "border-[var(--cal-teal-fg)]",
  green: "border-[var(--cal-green-fg)]",
  orange: "border-[var(--cal-orange-fg)]",
  brown: "border-[var(--cal-brown-fg)]",
  gray: "border-[var(--cal-gray-fg)]",
};
const BOTH_DOT = "bg-[linear-gradient(135deg,var(--person1-avatar),var(--person2-avatar))]";

function groups(calendars: LinkedCalendar[], work = false): Group[] {
  const linked = (owner: Person) =>
    calendars
      .filter((c) => c.enabled && c.owner === owner)
      .map((c) => {
        const color = calendarColor(c.color);
        return {
          id: c.id,
          label: c.name,
          sub: calendarSource(c),
          dot: color.dot,
          ring: EDGE[c.color],
        };
      });
  return [
    {
      label: "Tagged",
      // Work mode shows Work cards in place of the family's projects and Upkeep (2026-11-16).
      sources: [
        ...(work
          ? [{ id: "work", label: "Work cards", sub: "Tagged · Work", dot: "bg-[var(--person1-avatar)]", ring: "border-[var(--person1-avatar)]" }]
          : [
              { id: "projects", label: "Projects", sub: "Tagged · by person", dot: BOTH_DOT, ring: "border-[var(--person1-avatar)]" },
              { id: "maintenance", label: "Maintenance", sub: "Tagged", dot: "bg-warn", ring: "border-warn" },
            ]),
        { id: "events", label: "Tagged events", sub: "Tagged", dot: "bg-accent", ring: "border-accent" },
      ],
    },
    { label: NAME1, person: P1, sources: linked(P1) },
    { label: NAME2, person: P2, sources: linked(P2) },
  ].filter((g) => g.sources.length > 0);
}

/**
 * The grouped list: Tagged / the owner / the other person. `checkbox` (the computer's side column) shows
 * colored boxes, filled when showing and hollow when hidden; `switch` (the phone's sheet)
 * shows a color dot and an on/off switch. While the All / the owner / the other person switch is on one
 * person, the other person's calendars are dimmed, since they're hidden anyway.
 */
export function CalendarList({
  calendars,
  person,
  mode,
}: {
  calendars: LinkedCalendar[];
  person: Person | null;
  mode: "checkbox" | "switch";
}) {
  const { isShown, toggle } = useHiddenSources();
  const work = useMode().mode === "work";
  return (
    <div className="flex flex-col gap-4">
      {groups(calendars, work).map((g) => {
        const filtered = !!person && !!g.person && g.person !== person;
        return (
          <section key={g.label} aria-label={g.label}>
            <h3 className="flex items-baseline justify-between gap-2 px-1 text-[11px] font-semibold tracking-[0.1em] text-muted uppercase">
              {g.label}
              {filtered && (
                <span className="font-semibold tracking-normal normal-case">Showing {personName(person)} only</span>
              )}
            </h3>
            <div
              className={`mt-1.5 overflow-hidden ${mode === "switch" ? "bg-surface/30 border border-line-soft rounded-xl" : ""} ${
                filtered ? "opacity-50" : ""
              }`}
            >
              {g.sources.map((s, i) => {
                const on = isShown(s.id);
                const text = (
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold">{s.label}</span>
                    <span className="block truncate text-[12px] font-semibold text-muted">{s.sub}</span>
                  </span>
                );
                if (mode === "switch") {
                  return (
                    <div
                      key={s.id}
                      className={`flex min-h-14 items-center gap-3 px-3.5 py-2 ${i > 0 ? "border-t border-line-soft" : ""}`}
                    >
                      <span className={`size-3 shrink-0 rounded-pill ${s.dot}`} />
                      {text}
                      <Switch on={on} onChange={() => toggle(s.id)} label={`Show ${s.label}`} />
                    </div>
                  );
                }
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => toggle(s.id)}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-1 text-left hover:bg-ink/[0.04]"
                  >
                    <span
                      className={`flex size-5 shrink-0 items-center justify-center rounded-xs border-2 text-paper ${
                        on ? `${s.dot} border-transparent` : `${s.ring} bg-transparent`
                      }`}
                    >
                      {on && <CheckIcon className="size-3.5" />}
                    </span>
                    {text}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** "+ Link Calendar": the linked calendars part of Settings. */
export function LinkCalendarButton({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/settings?s=calendar"
      className={`bg-surface/50 border border-line-soft flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-[14px] font-semibold ${className}`}
    >
      <PlusIcon className="size-4 text-accent" /> Link Calendar
    </Link>
  );
}

/** The round sliders button that opens the calendar list in a frosted bottom sheet. */
export function CalendarsButton({
  calendars,
  person,
  className = "",
}: {
  calendars: LinkedCalendar[];
  person: Person | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { isShown } = useHiddenSources();
  const all = groups(calendars).flatMap((g) => g.sources);
  const shown = all.filter((s) => isShown(s.id)).length;
  return (
    <>
      <button
        type="button"
        aria-label={`Calendars, ${shown} of ${all.length} showing`}
        title="Which calendars to show"
        onClick={() => setOpen(true)}
        className={`bg-surface/50 border border-line-soft relative flex size-12 shrink-0 items-center justify-center rounded-md text-accent ${className}`}
      >
        <SlidersIcon className="size-5" />
        {shown < all.length && (
          <span className="absolute -top-0.5 -right-0.5 size-3 rounded-pill bg-accent ring-2 ring-[var(--panel)]" />
        )}
      </button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={`Showing ${shown} of ${all.length}`}
        
      >
        <CalendarList calendars={calendars} person={person} mode="switch" />
        <LinkCalendarButton className="mt-4 w-full" />
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="bg-accent hover:bg-accent-hover text-accent-ink mt-3 min-h-13 w-full rounded-md text-lg font-semibold"
        >
          Done
        </button>
      </Sheet>
    </>
  );
}
