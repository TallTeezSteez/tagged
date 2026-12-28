"use client";

// More Calendar views: Multi-day (2 to 7 days as an hour grid),
// Multi-week (2 or 3 weeks as a month-style grid) and Year (twelve small months). Agenda lives
// in the Calendar page itself, since it uses the page's own list rows with their check.
// They use the same chips and colors as Side by side (`Chip`, `toneColor` in calendar-panes.tsx).
import { useEffect, useRef, useState } from "react";
import { Chip, toneColor } from "@/components/calendar-panes";
import type { CalEvent, OpenEvent } from "@/lib/calendar-events";
import { addDays, fromISO, toISO } from "@/lib/dates";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const HOUR_PX = 44;
const FIRST_HOUR = 6;
const LAST_HOUR = 23;
const GUTTER = 46;
const hourLabel = (h: number) => (h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`);
const minutesOf = (iso: string) => {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
};
const longDay = (iso: string) => fromISO(iso).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });

/** Timed items of one day, placed in side-by-side lanes when they overlap. */
function placeTimed(day: string, events: CalEvent[]) {
  const timed = events
    .filter((e) => e.startAt)
    .map((e) => {
      const start = Math.max(minutesOf(e.startAt!), FIRST_HOUR * 60);
      const sameDay = e.endAt && toISO(new Date(e.endAt)) === day;
      const end = Math.min(sameDay ? minutesOf(e.endAt!) : 24 * 60, (LAST_HOUR + 1) * 60);
      return { e, start, end: Math.max(end, start + 30) };
    })
    .sort((a, b) => a.start - b.start);
  const lanes: number[] = [];
  const placed = timed.map((t) => {
    let lane = lanes.findIndex((endsAt) => endsAt <= t.start);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = t.end;
    return { ...t, lane };
  });
  return { placed, width: Math.max(1, lanes.length) };
}

function useNowMinutes() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now.getHours() * 60 + now.getMinutes();
}

/** Multi-day: `days` as columns over one hour grid, all-day items on top, a line for now. */
export function MultiDayGrid({
  days,
  today,
  byDay,
  onOpen,
  onPickDay,
}: {
  days: string[];
  today: string;
  byDay: Map<string, CalEvent[]>;
  onOpen: (open: OpenEvent) => void;
  onPickDay: (iso: string) => void;
}) {
  const nowMin = useNowMinutes();
  const scroller = useRef<HTMLDivElement>(null);
  const hasToday = days.includes(today);
  useEffect(() => {
    const at = hasToday ? Math.max(nowMin / 60 - 1, FIRST_HOUR) : 7;
    scroller.current?.scrollTo({ top: (at - FIRST_HOUR) * HOUR_PX });
    // Only when the days change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days[0], days.length]);
  const hours = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => FIRST_HOUR + i);
  const cols = { gridTemplateColumns: `${GUTTER}px repeat(${days.length}, minmax(0, 1fr))` };
  return (
    <section aria-label="Multi-day" className="mt-4 flex h-[calc(100dvh-17rem)] min-h-[380px] flex-col overflow-hidden rounded-lg border border-line-soft bg-panel md:h-[calc(100dvh-13rem)]">
      <div className="grid border-b border-line-soft bg-ground/60" style={cols}>
        <span />
        {days.map((iso) => (
          <button key={iso} type="button" onClick={() => onPickDay(iso)} aria-label={`Open ${longDay(iso)}`} className="flex min-w-0 flex-col items-center gap-0.5 border-l border-line-soft py-1.5">
            <span className={`text-[11px] font-semibold uppercase ${iso === today ? "text-accent" : "text-muted"}`}>{WEEKDAYS[fromISO(iso).getDay()]}</span>
            <span className={`flex size-7 items-center justify-center rounded-pill text-[14px] font-semibold ${iso === today ? "bg-accent text-accent-ink" : ""}`}>{fromISO(iso).getDate()}</span>
          </button>
        ))}
      </div>
      {/* All-day items (projects, Upkeep, all-day events). */}
      <div className="grid max-h-[30%] overflow-y-auto border-b border-line-soft" style={cols}>
        <span className="self-center pr-1.5 text-right text-[10.5px] text-subtle">All day</span>
        {days.map((iso) => (
          <div key={iso} className="flex min-h-[34px] min-w-0 flex-col gap-0.5 border-l border-line-soft p-1">
            {(byDay.get(iso) ?? [])
              .filter((e) => !e.startAt)
              .map((e) => (
                <Chip key={e.key} e={e} onOpen={onOpen} className="py-0 text-[11px]" />
              ))}
          </div>
        ))}
      </div>
      <div ref={scroller} className="no-scrollbar relative min-h-0 flex-1 overflow-y-auto">
        <div className="relative grid" style={{ ...cols, height: hours.length * HOUR_PX }}>
          <div className="relative">
            {hours.map((h, i) => (
              <span key={h} className="absolute right-0 w-full pr-1.5 text-right text-[10.5px] text-subtle" style={{ top: i * HOUR_PX - 7 }}>
                {i === 0 ? "" : hourLabel(h)}
              </span>
            ))}
          </div>
          {days.map((iso) => {
            const { placed, width } = placeTimed(iso, byDay.get(iso) ?? []);
            return (
              <div key={iso} className="relative min-w-0 border-l border-line-soft">
                {hours.map((h, i) => (
                  <div key={h} className="absolute right-0 left-0 border-t border-line-soft" style={{ top: i * HOUR_PX }} />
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
                      left: `calc(2px + (100% - 4px) * ${lane / width})`,
                      width: `calc((100% - 4px) / ${width} - 2px)`,
                    }}
                  />
                ))}
                {iso === today && nowMin >= FIRST_HOUR * 60 && (
                  <div aria-hidden className="pointer-events-none absolute right-0 left-0 h-0.5 bg-err" style={{ top: ((nowMin - FIRST_HOUR * 60) / 60) * HOUR_PX }}>
                    <span className="absolute -top-[4px] -left-[5px] size-2.5 rounded-pill bg-err" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** Multi-week: 2 or 3 weeks from the Sunday on or before `start`, like a short month grid.
 * On a phone (`compact`) each day is a number with dots; the day list under it shows the items. */
export function MultiWeekGrid({
  start,
  weeks,
  today,
  selected,
  byDay,
  compact,
  onOpen,
  onPick,
  onOpenDay,
}: {
  start: string;
  weeks: number;
  today: string;
  selected: string;
  byDay: Map<string, CalEvent[]>;
  compact?: boolean;
  onOpen: (open: OpenEvent) => void;
  onPick: (iso: string) => void;
  onOpenDay: (iso: string) => void;
}) {
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  if (compact)
    return (
      <div className="mt-3 rounded-lg border border-line-soft bg-surface/30 px-1 pt-2.5 pb-1.5">
        <div className="grid grid-cols-7 text-center text-[12px] font-semibold text-muted">
          {WEEKDAYS.map((d) => (
            <div key={d}>{d[0]}</div>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-7">
          {days.map((iso) => (
            <DotDay key={iso} iso={iso} today={today} selected={selected} events={byDay.get(iso) ?? []} onClick={() => onPick(iso)} showMonth={iso === start || fromISO(iso).getDate() === 1} />
          ))}
        </div>
      </div>
    );
  return (
    <div className="mt-4 overflow-hidden rounded-lg bg-line-soft">
      <div className="grid grid-cols-7 gap-px">
        {WEEKDAYS.map((d) => (
          <div key={d} className="bg-surface px-2 py-1.5 text-[12px] font-semibold text-muted uppercase">
            {d}
          </div>
        ))}
        {days.map((iso) => {
          const events = byDay.get(iso) ?? [];
          const isToday = iso === today;
          const max = weeks === 2 ? 7 : 5;
          const shown = events.length > max ? events.slice(0, max - 1) : events;
          const d = fromISO(iso);
          return (
            <div
              key={iso}
              onClick={() => onPick(iso)}
              onDoubleClick={() => onOpenDay(iso)}
              className={`flex min-w-0 cursor-default flex-col gap-0.5 bg-surface px-1.5 py-1.5 ${iso === selected && !isToday ? "bg-[color-mix(in_srgb,var(--surface)_88%,var(--accent))]" : ""}`}
              style={{ minHeight: `calc((100dvh - 15rem) / ${weeks})` }}
            >
              <button type="button" onClick={() => onOpenDay(iso)} aria-label={`Open ${longDay(iso)}`} className="mb-0.5 flex items-center gap-1 self-start">
                <span className={`flex size-6 items-center justify-center rounded-pill text-[13px] font-semibold ${isToday ? "bg-accent text-accent-ink" : ""}`}>{d.getDate()}</span>
                {(iso === start || d.getDate() === 1) && <span className="text-[12px] font-semibold text-muted">{d.toLocaleDateString("en-US", { month: "short" })}</span>}
              </button>
              {shown.map((e) => (
                <Chip key={e.key} e={e} onOpen={onOpen} className="py-0 text-[11px]" />
              ))}
              {events.length > max && <span className="px-1 text-[11px] font-semibold text-muted">+{events.length - shown.length} more</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** A small date with up to three dots under it (phone Multi-week, Year). */
function DotDay({
  iso,
  today,
  selected,
  events,
  onClick,
  showMonth,
  small,
}: {
  iso: string;
  today: string;
  selected: string;
  events: CalEvent[];
  onClick: () => void;
  showMonth?: boolean;
  small?: boolean;
}) {
  const isToday = iso === today;
  const isSel = iso === selected;
  const d = fromISO(iso);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isSel}
      aria-label={`${longDay(iso)}, ${events.length} item${events.length === 1 ? "" : "s"}`}
      className={`mx-auto flex flex-col items-center justify-start ${small ? "h-[26px] w-full gap-px" : "h-[50px] w-11 gap-0.5"}`}
    >
      <span
        className={`flex items-center justify-center rounded-pill ${small ? "size-[19px] text-[11px]" : "size-[30px] text-[16px]"} ${
          isToday ? "bg-accent font-semibold text-accent-ink" : isSel ? "font-semibold text-accent ring-2 ring-accent" : "font-medium"
        }`}
      >
        {d.getDate()}
      </span>
      {!small && showMonth && <span className="-mt-0.5 text-[9.5px] leading-none font-semibold text-muted uppercase">{d.toLocaleDateString("en-US", { month: "short" })}</span>}
      <span className={`flex items-center gap-0.5 ${small ? "h-[3px]" : "h-[5px]"}`}>
        {events.slice(0, 3).map((e) => (
          <span key={e.key} className={`${small ? "size-[3px]" : "size-[5px]"} rounded-pill`} style={{ background: toneColor(e.tone) }} />
        ))}
      </span>
    </button>
  );
}

/** Year: twelve small months. Tap a day to pick it (its items show in the day list); tap a
 * month's name, or double-click a day, to open it bigger. */
export function YearGrid({
  year,
  today,
  selected,
  byDay,
  onPick,
  onOpenMonth,
  onOpenDay,
}: {
  year: number;
  today: string;
  selected: string;
  byDay: Map<string, CalEvent[]>;
  onPick: (iso: string) => void;
  onOpenMonth: (iso: string) => void;
  onOpenDay: (iso: string) => void;
}) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:mt-4 xl:grid-cols-4">
      {Array.from({ length: 12 }, (_, m) => {
        const first = new Date(year, m, 1);
        const lead = first.getDay();
        const count = new Date(year, m + 1, 0).getDate();
        const firstISO = toISO(first);
        const thisMonth = today.slice(0, 7) === firstISO.slice(0, 7);
        return (
          <section key={m} aria-label={first.toLocaleDateString("en-US", { month: "long" })} className="rounded-lg border border-line-soft bg-surface/30 px-1.5 pt-2 pb-1.5">
            <button type="button" onClick={() => onOpenMonth(firstISO)} className={`mb-1 px-1.5 text-[15px] font-semibold ${thisMonth ? "text-accent" : ""}`}>
              {first.toLocaleDateString("en-US", { month: "long" })}
            </button>
            <div className="grid grid-cols-7 text-center text-[10px] font-semibold text-muted">
              {WEEKDAYS.map((d) => (
                <div key={d}>{d[0]}</div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {Array.from({ length: lead }, (_, i) => (
                <span key={`b${i}`} />
              ))}
              {Array.from({ length: count }, (_, i) => {
                const iso = addDays(firstISO, i);
                return (
                  <div key={iso} onDoubleClick={() => onOpenDay(iso)}>
                    <DotDay small iso={iso} today={today} selected={selected} events={byDay.get(iso) ?? []} onClick={() => onPick(iso)} />
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
