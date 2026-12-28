"use client";

// Side by side: the Calendar in up to 3 panes.
// Each pane picks its own calendar (the owner, the other person, Tagged, Everyone, or one linked calendar) and
// its own view (Day, Week or Month); ‹ Today › on the page moves them all together. A Day pane is
// an hour grid with the all-day items on top and a line for now; Week is 7 short columns; Month
// is the month grid. On a phone the panes sit in a row you swipe through (Day panes two at a time).
import { P1, P2, NAME1, NAME2, INITIAL1, INITIAL2 } from "@/lib/people";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { type CalEvent, type OpenEvent, type Tone } from "@/lib/calendar-events";
import { MAX_PANES, useCalendarPanes, type CalendarPane, type PaneView } from "@/lib/calendar-filters";
import { addDays, fromISO, toISO } from "@/lib/dates";
import type { LinkedCalendar } from "@/lib/types";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TONE_COLOR: Record<string, string> = {
  [P1]: "var(--blue)",
  [P2]: "var(--pink)",
  both: "var(--blue)",
  project: "var(--muted)",
  tagged: "var(--accent)",
  maintenance: "var(--warn)",
  overdue: "var(--err)",
};
export const toneColor = (t: Tone) => TONE_COLOR[t] ?? `var(--cal-${t}-fg)`;

/** Whether an item belongs in a pane showing `who`. */
export function inPane(e: CalEvent, who: string) {
  if (who === "all") return true;
  if (who.startsWith("cal:")) return e.source === who.slice(4);
  const tagged = e.kind === "maintenance" || e.source === "events" || (e.kind === "project" && (!e.assignee || e.assignee === "both"));
  if (who === "tagged") return tagged;
  if (e.kind === "project") return e.assignee === who;
  return e.kind === "event" && e.owner === who;
}

function paneName(who: string, calendars: LinkedCalendar[]) {
  if (who === P1) return NAME1;
  if (who === P2) return NAME2;
  if (who === "tagged") return "Tagged";
  if (who === "all") return "Everyone";
  return calendars.find((c) => `cal:${c.id}` === who)?.name ?? "Calendar";
}

function PaneBadge({ who, calendars }: { who: string; calendars: LinkedCalendar[] }) {
  const color =
    who === P1 ? "var(--blue)" : who === P2 ? "var(--pink)" : who === "tagged" || who === "all" ? "var(--accent)" : `var(--cal-${calendars.find((c) => `cal:${c.id}` === who)?.color ?? "blue"}-fg)`;
  const letter = who === P1 ? INITIAL1 : who === P2 ? INITIAL2 : who === "all" ? "★" : who === "tagged" ? "✓" : "•";
  return (
    <span aria-hidden className={`flex size-6 shrink-0 max-md:hidden items-center justify-center text-[12px] font-semibold text-accent-ink ${who === P1 || who === P2 ? "rounded-pill" : "rounded-sm"}`} style={{ background: color }}>
      {letter}
    </span>
  );
}

/** One item: an edge in its calendar's color on a 20% tint. Opens like the other views. */
export function Chip({ e, onOpen, className = "", style }: { e: CalEvent; onOpen: (open: OpenEvent) => void; className?: string; style?: React.CSSProperties }) {
  const c = toneColor(e.tone);
  const look = { borderLeft: `3px solid ${c}`, background: `color-mix(in srgb, ${c} 20%, var(--panel))`, ...style };
  const body = (
    <>
      <span className="block truncate font-semibold capitalize">{e.title}</span>
      {e.time && <span className="pane-time block truncate text-[11px] text-muted">{e.time}</span>}
    </>
  );
  const cls = `block min-w-0 overflow-hidden rounded-xs px-1.5 py-0.5 text-left text-[12px] leading-[16px] ${className}`;
  if (e.open) {
    const open = e.open;
    return (
      <button type="button" onClick={() => onOpen(open)} className={cls} style={look}>
        {body}
      </button>
    );
  }
  return (
    <Link href={e.href ?? "#"} className={cls} style={look}>
      {body}
    </Link>
  );
}

const HOUR_PX = 44;
const FIRST_HOUR = 6;
const LAST_HOUR = 23;
const hourLabel = (h: number) => (h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`);
const minutesOf = (iso: string) => {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
};

/** A Day pane: the all-day strip, then the hours with timed items side by side when they overlap. */
function DayPane({ day, today, events, onOpen }: { day: string; today: string; events: CalEvent[]; onOpen: (open: OpenEvent) => void }) {
  const allDay = events.filter((e) => !e.startAt);
  const timed = events
    .filter((e) => e.startAt)
    .map((e) => {
      const start = Math.max(minutesOf(e.startAt!), FIRST_HOUR * 60);
      const sameDay = e.endAt && toISO(new Date(e.endAt)) === day;
      const end = Math.min(sameDay ? minutesOf(e.endAt!) : 24 * 60, (LAST_HOUR + 1) * 60);
      return { e, start, end: Math.max(end, start + 30) };
    })
    .sort((a, b) => a.start - b.start);
  // Lanes: each item takes the first lane free at its start; a group shares the width.
  const lanes: number[] = [];
  const placed = timed.map((t) => {
    let lane = lanes.findIndex((endsAt) => endsAt <= t.start);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = t.end;
    return { ...t, lane };
  });
  const width = Math.max(1, lanes.length);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Start around 7 AM, or an hour before now on today.
    const at = day === today ? Math.max(nowMin / 60 - 1, FIRST_HOUR) : 7;
    scroller.current?.scrollTo({ top: (at - FIRST_HOUR) * HOUR_PX });
    // Only when the day changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);
  const hours = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => FIRST_HOUR + i);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-[38px] flex-col gap-1 border-b border-line-soft py-1.5 pr-1.5 pl-[50px]">
        {allDay.map((e) => (
          <Chip key={e.key} e={e} onOpen={onOpen} />
        ))}
      </div>
      <div ref={scroller} className="no-scrollbar relative min-h-0 flex-1 overflow-y-auto">
        <div className="relative" style={{ height: hours.length * HOUR_PX }}>
          {hours.map((h, i) => (
            <div key={h} className="absolute right-0 left-0 border-t border-line-soft" style={{ top: i * HOUR_PX }}>
              <span className="absolute -top-2 left-0 w-[44px] pr-1.5 text-right text-[10.5px] text-subtle">{i === 0 ? "" : hourLabel(h)}</span>
            </div>
          ))}
          {placed.map(({ e, start, end, lane }) => (
            <Chip
              key={e.key}
              e={e}
              onOpen={onOpen}
              className="absolute"
              style={{
                top: ((start - FIRST_HOUR * 60) / 60) * HOUR_PX + 1,
                height: Math.max(((end - start) / 60) * HOUR_PX - 2, 20),
                left: `calc(50px + (100% - 54px) * ${lane / width})`,
                width: `calc((100% - 54px) / ${width} - 2px)`,
              }}
            />
          ))}
          {day === today && nowMin >= FIRST_HOUR * 60 && (
            <div aria-hidden className="pointer-events-none absolute right-0 left-[44px] h-0.5 bg-err" style={{ top: ((nowMin - FIRST_HOUR * 60) / 60) * HOUR_PX }}>
              <span className="absolute -top-[4px] -left-[5px] size-2.5 rounded-pill bg-err" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function WeekPane({ day, today, byDay, onOpen, onPickDay }: { day: string; today: string; byDay: (iso: string) => CalEvent[]; onOpen: (open: OpenEvent) => void; onPickDay: (iso: string) => void }) {
  const start = addDays(day, -fromISO(day).getDay());
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="grid min-h-0 flex-1 grid-cols-7">
      {week.map((iso, i) => (
        <div key={iso} className={`flex min-w-0 flex-col gap-1 overflow-hidden p-1 ${i ? "border-l border-line-soft" : ""}`}>
          <button type="button" onClick={() => onPickDay(iso)} className="flex flex-col items-center gap-0.5 pb-1">
            <span className={`text-[11px] font-semibold uppercase ${iso === today ? "text-accent" : "text-muted"}`}>{WEEKDAYS[i]}</span>
            <span className={`flex size-5 items-center justify-center rounded-pill text-[12px] font-semibold ${iso === today ? "bg-accent text-accent-ink" : ""}`}>{fromISO(iso).getDate()}</span>
          </button>
          {byDay(iso).map((e) => (
            <Chip key={e.key} e={e} onOpen={onOpen} />
          ))}
        </div>
      ))}
    </div>
  );
}

function MonthPane({ day, today, byDay, onOpen, onPickDay }: { day: string; today: string; byDay: (iso: string) => CalEvent[]; onOpen: (open: OpenEvent) => void; onPickDay: (iso: string) => void }) {
  const d = fromISO(day);
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const gridStart = addDays(toISO(first), -first.getDay());
  const weeks = Math.ceil((first.getDay() + new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()) / 7);
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(gridStart, i));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid grid-cols-7 border-b border-line-soft">
        {WEEKDAYS.map((w) => (
          <div key={w} className="px-1.5 py-1 text-[11px] font-semibold text-muted">
            {w}
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7" style={{ gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }}>
        {days.map((iso, i) => {
          const events = byDay(iso);
          const out = fromISO(iso).getMonth() !== d.getMonth();
          const shown = events.length > 3 ? events.slice(0, 2) : events;
          return (
            <div key={iso} className={`flex min-h-[86px] min-w-0 flex-col gap-0.5 overflow-hidden border-b border-line-soft p-1 ${i % 7 ? "border-l" : ""} ${out ? "bg-ground/40" : ""}`}>
              <button
                type="button"
                onClick={() => onPickDay(iso)}
                aria-label={fromISO(iso).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}
                className={`flex size-[22px] shrink-0 items-center justify-center rounded-pill text-[12px] font-semibold ${iso === today ? "bg-accent text-accent-ink" : out ? "text-overlay" : ""}`}
              >
                {fromISO(iso).getDate()}
              </button>
              {shown.map((e) => (
                <Chip key={e.key} e={e} onOpen={onOpen} className={`py-0 text-[11px] [&_.pane-time]:hidden ${out ? "opacity-50" : ""}`} />
              ))}
              {events.length > 3 && <span className="px-1 text-[10.5px] font-semibold text-muted">+{events.length - 2} more</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The panes, side by side. `events` is every shown item (hidden calendars already left out). */
export function CalendarPanes({
  day,
  today,
  events,
  calendars,
  onOpen,
  onPickDay,
}: {
  day: string;
  today: string;
  events: CalEvent[];
  calendars: LinkedCalendar[];
  onOpen: (open: OpenEvent) => void;
  /** A date tapped in a Week or Month pane: that pane goes to Day on that date. */
  onPickDay: (iso: string) => void;
}) {
  const [panes, setPanes] = useCalendarPanes();
  const set = (i: number, patch: Partial<CalendarPane>) => setPanes(panes.map((p, k) => (k === i ? { ...p, ...patch } : p)));
  const choices = [
    [P1, NAME1],
    [P2, NAME2],
    ["tagged", "Tagged"],
    ["all", "Everyone"],
    ...calendars.filter((c) => c.enabled).map((c) => [`cal:${c.id}`, c.name]),
  ];
  return (
    <div className="no-scrollbar mt-4 flex snap-x snap-mandatory gap-2 overflow-x-auto md:grid md:snap-none md:gap-3 md:overflow-visible" style={{ gridTemplateColumns: `repeat(${panes.length}, minmax(0, 1fr))` }}>
      {panes.map((p, i) => {
        const mine = events.filter((e) => inPane(e, p.who));
        const byDay = (iso: string) => mine.filter((e) => e.day === iso);
        return (
          <section
            key={i}
            aria-label={`${paneName(p.who, calendars)} pane`}
            className={`flex h-[calc(100dvh-21rem)] min-h-[360px] md:h-[calc(100dvh-15.5rem)] md:min-h-[420px] shrink-0 snap-start flex-col overflow-hidden rounded-lg border border-line-soft bg-panel md:w-auto md:shrink ${
              p.view === "day" ? "w-[calc(50%-4px)]" : "w-full"
            }`}
          >
            <div className="flex items-center gap-1.5 border-b border-line-soft bg-ground/60 px-2 py-1.5">
              <PaneBadge who={p.who} calendars={calendars} />
              <label className="min-w-0 flex-1">
                <span className="sr-only">Calendar in this pane</span>
                <select value={p.who} onChange={(e) => set(i, { who: e.target.value })} className="bare w-full min-w-0 truncate bg-transparent text-[14px] font-semibold">
                  {choices.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="sr-only">View in this pane</span>
                <select value={p.view} onChange={(e) => set(i, { view: e.target.value as PaneView })} className="h-7 rounded-sm px-1.5 text-[12px]">
                  <option value="day">Day</option>
                  <option value="week">Week</option>
                  <option value="month">Month</option>
                </select>
              </label>
              {panes.length > 1 && (
                <button type="button" aria-label="Close this pane" title="Close pane" onClick={() => setPanes(panes.filter((_, k) => k !== i))} className="flex size-7 shrink-0 items-center justify-center rounded-pill text-muted hover:bg-surface hover:text-ink">
                  ✕
                </button>
              )}
            </div>
            {p.view === "day" && <DayPane day={day} today={today} events={byDay(day)} onOpen={onOpen} />}
            {p.view === "week" && <WeekPane day={day} today={today} byDay={byDay} onOpen={onOpen} onPickDay={(iso) => (set(i, { view: "day" }), onPickDay(iso))} />}
            {p.view === "month" && <MonthPane day={day} today={today} byDay={byDay} onOpen={onOpen} onPickDay={(iso) => (set(i, { view: "day" }), onPickDay(iso))} />}
          </section>
        );
      })}
    </div>
  );
}

/** + Add pane: a new pane picks a calendar not shown yet, in the last pane's view. */
export function AddPaneButton({ className = "" }: { className?: string }) {
  const [panes, setPanes] = useCalendarPanes();
  if (panes.length >= MAX_PANES) return null;
  const used = new Set(panes.map((p) => p.who));
  const who = [P1, P2, "tagged", "all"].find((w) => !used.has(w)) ?? "all";
  return (
    <button type="button" onClick={() => setPanes([...panes, { who, view: panes[panes.length - 1]?.view ?? "day" }])} className={`btn ${className}`}>
      + Add pane
    </button>
  );
}

/** How far ‹ › move: the biggest view any pane shows. */
export function usePaneStep(): PaneView {
  const [panes] = useCalendarPanes();
  return panes.some((p) => p.view === "month") ? "month" : panes.some((p) => p.view === "week") ? "week" : "day";
}
