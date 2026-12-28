"use client";

import { P1, P2 } from "@/lib/people";
import { useCallback, useEffect, useMemo, useState } from "react";
import { addDays, fromISO, maintenanceTone, toISO } from "@/lib/dates";
import type { LinkedEvent } from "@/lib/linked-events";
import {
  CALENDAR_COLORS,
  everyLabel,
  personName,
  type Assignee,
  taggedEventTime,
  type CalendarColor,
  type Card,
  type EventTime,
  type Folder,
  type LinkedCalendar,
  type MaintenanceItem,
  type Person,
  type TaggedEvent,
} from "@/lib/types";

/**
 * The color an item shows in. Project due dates go by person (the owner blue, the other person pink,
 * both for Both, gray when nobody's assigned), maintenance is yellow, anything overdue
 * is red, our own Tagged events use the button color, and linked calendars their color.
 */
export type Tone = Assignee | "project" | "tagged" | "maintenance" | "overdue" | CalendarColor;

/** One thing shown on one day of the calendar. */
export type CalEvent = {
  key: string;
  day: string; // "YYYY-MM-DD"
  title: string;
  time?: string; // "10:00 AM" for timed outside events
  startAt?: string; // ISO start and end of a timed event, on its first day (Side by side's hour grid)
  endAt?: string;
  sort: string;
  source: string; // "projects", "maintenance", "events", or a linked calendar id
  kind: "project" | "maintenance" | "event";
  tone: Tone;
  subtitle: string;
  assignee?: Assignee | null; // project cards
  high?: boolean; // a High priority project card
  owner?: Person; // a linked calendar's owner
  cardId?: string;
  /** A Work card (Work mode's Calendar). */
  workCardId?: string;
  maintenanceId?: string;
  href?: string;
  open?: OpenEvent; // an event that opens in the event sheet when tapped
};

export type OpenEvent =
  | { kind: "tagged"; event: TaggedEvent }
  | { kind: "linked"; event: LinkedEvent };

const BOTH_TINT = "bg-[linear-gradient(90deg,var(--person1-bg),var(--person2-bg))] text-ink/80";
const BOTH_DOT = "bg-[linear-gradient(90deg,var(--person1-avatar),var(--person2-avatar))]";

/** A tinted background with matching text, for chips and tiles. */
export const CHIP: Record<Tone, string> = {
  [P1]: "bg-[var(--person1-bg)] text-[var(--person1-fg)]",
  [P2]: "bg-[var(--person2-bg)] text-[var(--person2-fg)]",
  both: BOTH_TINT,
  project: "bg-[var(--both-bg)] text-[var(--both-fg)]",
  tagged: "bg-accent-soft text-accent",
  maintenance: "bg-warn-soft text-warn",
  overdue: "bg-err-soft text-err",
  ...(Object.fromEntries(CALENDAR_COLORS.map((c) => [c.value, c.chip])) as Record<CalendarColor, string>),
};

/** A solid dot in the item's color. */
export const DOT: Record<Tone, string> = {
  [P1]: "bg-[var(--person1-avatar)]",
  [P2]: "bg-[var(--person2-avatar)]",
  both: BOTH_DOT,
  project: "bg-muted",
  tagged: "bg-accent",
  maintenance: "bg-warn",
  overdue: "bg-err",
  ...(Object.fromEntries(CALENDAR_COLORS.map((c) => [c.value, c.dot])) as Record<CalendarColor, string>),
};

/** The Calendar's All / the owner / the other person switch: a person's linked calendars and the project
 * cards for them or Both. Maintenance and Tagged events always show. */
export function forPerson(e: CalEvent, person: Person | null) {
  if (!person || e.kind === "maintenance" || e.source === "events") return true;
  if (e.kind === "project") return e.assignee === person || e.assignee === "both";
  return e.owner === person;
}

export function taggedEvents(
  cards: Card[],
  folders: Folder[],
  maintenance: MaintenanceItem[],
  events: TaggedEvent[],
): CalEvent[] {
  const out: CalEvent[] = [];
  for (const c of cards) {
    if (!c.due_date || c.archived_at || c.status === "done") continue;
    const folder = folders.find((f) => f.id === c.folder_id);
    const late = maintenanceTone(c.due_date) === "overdue";
    out.push({
      key: `card-${c.id}`,
      day: c.due_date,
      title: c.title,
      sort: `0${c.title}`,
      source: "projects",
      kind: "project",
      tone: late ? "overdue" : (c.assignee ?? "project"),
      subtitle: [
        "Project",
        folder?.name,
        c.assignee && (c.assignee === "both" ? "Both" : personName(c.assignee)),
        late && "Late",
      ]
        .filter(Boolean)
        .join(" · "),
      assignee: c.assignee,
      high: c.priority === "high",
      cardId: c.id,
      href: `/projects/${c.id}`,
    });
  }
  for (const m of maintenance) {
    out.push({
      key: `maint-${m.id}`,
      day: m.next_due,
      title: m.title,
      sort: `1${m.title}`,
      source: "maintenance",
      kind: "maintenance",
      tone: maintenanceTone(m.next_due) === "overdue" ? "overdue" : "maintenance",
      subtitle: `Maintenance · ${everyLabel(m.interval_count, m.interval_unit)}`,
      maintenanceId: m.id,
      href: `/maintenance/${m.id}`,
    });
  }
  for (const e of events) {
    out.push(
      ...spread(`event-${e.id}`, taggedEventTime(e), e.title, "events", "tagged", "Tagged", undefined, {
        kind: "tagged",
        event: e,
      }),
    );
  }
  return out;
}

/** Work cards with a due date: they're
 *  the owner's, so they show under him; the check marks one done, tapping opens it in Work. */
export function workCalEvents(cards: { id: string; title: string; due_date: string | null; due_time?: string | null; status: string; archived_at: string | null; priority: string | null; area_id: string | null }[], areas: { id: string; name: string }[]): CalEvent[] {
  const out: CalEvent[] = [];
  for (const c of cards) {
    if (!c.due_date || c.archived_at || c.status === "done") continue;
    const late = maintenanceTone(c.due_date) === "overdue";
    const time = c.due_time ? new Date(`${c.due_date}T${c.due_time}`) : null;
    out.push({
      key: `work-${c.id}`,
      day: c.due_date,
      title: c.title,
      ...(time ? { time: clockTime(time.toISOString()) } : {}),
      sort: `0${c.due_time ?? ""}${c.title}`,
      source: "work",
      kind: "project",
      tone: late ? "overdue" : P1,
      subtitle: ["Work", areas.find((a) => a.id === c.area_id)?.name, late && "Late"].filter(Boolean).join(" · "),
      assignee: P1,
      high: c.priority === "high",
      workCardId: c.id,
      href: `/work?c=${c.id}`,
    });
  }
  return out;
}

/** "10:00 AM" in the phone's time zone. */
export const clockTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** Put an event on each local day it covers. The time shows on its first day. */
function spread(
  key: string,
  t: EventTime,
  title: string,
  source: string,
  tone: Tone,
  calendarName: string,
  owner: Person | undefined,
  open: OpenEvent,
): CalEvent[] {
  let first: string, last: string, time: string | undefined;
  if (t.allDay) {
    first = t.start;
    last = addDays(t.end, -1);
  } else {
    const start = new Date(t.start);
    const end = new Date(+new Date(t.end) - 1); // end is exclusive
    first = toISO(start);
    last = toISO(end < start ? start : end);
    time = clockTime(t.start);
  }
  const out: CalEvent[] = [];
  for (let day = first, n = 0; day <= last && n < 60; day = addDays(day, 1), n++) {
    const timed = time && day === first;
    out.push({
      key: `${key}-${day}`,
      day,
      title,
      time: timed ? time : undefined,
      startAt: timed ? t.start : undefined,
      endAt: timed ? t.end : undefined,
      sort: timed ? `3${new Date(t.start).toISOString()}` : `2${title}`,
      source,
      kind: "event",
      tone,
      owner,
      subtitle: `${timed ? `${time} · ` : t.allDay ? "All day · " : ""}${calendarName}`,
      open,
    });
  }
  return out;
}

/** Spread outside events onto the local days they cover. */
export function linkedToCalEvents(events: LinkedEvent[], calendars: LinkedCalendar[]): CalEvent[] {
  const out: CalEvent[] = [];
  events.forEach((e, i) => {
    const cal = calendars.find((c) => c.id === e.calendarId);
    if (!cal) return;
    out.push(
      ...spread(`linked-${i}`, e, e.title, cal.id, cal.color, cal.name, cal.owner, { kind: "linked", event: e }),
    );
  });
  return out;
}

// Linked events are remembered per month, in memory and on the device, so the
// Calendar shows the last ones seen right away and refreshes them quietly.
type MonthBlock = { key: string; at: number; events: LinkedEvent[]; failed: string[] };
const STORAGE_KEY = "tagged-linked-events";
const KEEP_MONTHS = 18; // a Year view holds 12
const FRESH_MS = 60_000; // the month on screen is re-checked after a minute
const NEIGHBOR_FRESH_MS = 5 * 60_000; // the months either side, after five
let months: Record<string, MonthBlock> | null = null;
const inFlight = new Map<string, Promise<void>>();

function cachedMonths() {
  if (!months) {
    try {
      months = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") ?? {};
    } catch {
      months = {};
    }
  }
  return months!;
}

function saveMonths() {
  const all = cachedMonths();
  const keep = Object.entries(all)
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, KEEP_MONTHS);
  months = Object.fromEntries(keep);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(months));
  } catch {}
}

/** Forget remembered linked events (on log out). */
export function clearLinkedEventsCache() {
  months = {};
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

/** "2026-09" → the 42 days shown in that month's grid (Sunday before the 1st onward). */
function monthGrid(month: string) {
  const first = fromISO(`${month}-01`);
  const start = addDays(toISO(first), -first.getDay());
  return { start, end: addDays(start, 42) };
}

function shiftMonth(month: string, delta: number) {
  const d = fromISO(`${month}-01`);
  return toISO(new Date(d.getFullYear(), d.getMonth() + delta, 1)).slice(0, 7);
}

function isFresh(month: string, key: string, maxAge: number) {
  const b = cachedMonths()[month];
  return !!b && b.key === key && Date.now() - b.at < maxAge;
}

function fetchMonth(month: string, key: string) {
  const id = `${key}@${month}`;
  let p = inFlight.get(id);
  if (!p) {
    const { start, end } = monthGrid(month);
    const q = `start=${encodeURIComponent(fromISO(start).toISOString())}&end=${encodeURIComponent(fromISO(end).toISOString())}`;
    p = fetch(`/api/linked-events?${q}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { events: LinkedEvent[]; failed: string[] } | null) => {
        if (!data) return;
        cachedMonths()[month] = { key, at: Date.now(), events: data.events, failed: data.failed };
        saveMonths();
      })
      .catch(() => {})
      .finally(() => inFlight.delete(id));
    inFlight.set(id, p);
  }
  return p;
}

/**
 * Outside calendar events for the month grid around `day` (which also holds every
 * week and day in that month). Shows what was last seen at once, refreshes in the
 * background, and loads the months either side ahead of time.
 */
export function useLinkedEvents(day: string, calendars: LinkedCalendar[], span: string[] = []) {
  const month = day.slice(0, 7);
  // Year, Agenda and Multi-week show more than one month: `span` lists the extra months
  // ("2026-11") to load and merge, after the one on screen.
  const extra = span.filter((m) => m !== month).join(",");
  const enabledKey = calendars
    .filter((c) => c.enabled)
    .map((c) => `${c.id}:${c.url ?? c.google_calendar_id}`)
    .join("|");
  // Bumped after changing a Google event, to load the calendars again.
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => {
    for (const b of Object.values(cachedMonths())) b.at = 0;
    setVersion((v) => v + 1);
  }, []);
  const [blocks, setBlocks] = useState<MonthBlock[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!enabledKey) return;
    let live = true;
    const all = [month, ...(extra ? extra.split(",") : [])];
    const show = () => live && setBlocks(all.map((m) => cachedMonths()[m]).filter((b): b is MonthBlock => !!b));
    show();
    (async () => {
      const stale = all.filter((m) => !isFresh(m, enabledKey, FRESH_MS));
      if (stale.length) {
        setLoading(true);
        for (const m of stale) {
          if (!live) break;
          await fetchMonth(m, enabledKey);
          show();
        }
        if (live) setLoading(false);
      }
      for (const m of [shiftMonth(month, 1), shiftMonth(month, -1)]) {
        if (live && !isFresh(m, enabledKey, NEIGHBOR_FRESH_MS)) await fetchMonth(m, enabledKey);
      }
    })();
    return () => {
      live = false;
      setLoading(false);
    };
  }, [month, extra, enabledKey, version]);

  const merged = useMemo(() => {
    if (blocks.length < 2) return { events: blocks[0]?.events ?? [], failed: blocks[0]?.failed ?? [] };
    // Month grids overlap by a week or so, so the same event can come from two months.
    const seen = new Set<string>();
    const events: LinkedEvent[] = [];
    for (const b of blocks)
      for (const e of b.events) {
        const k = `${e.calendarId}|${e.eventId ?? e.title}|${e.start}`;
        if (seen.has(k)) continue;
        seen.add(k);
        events.push(e);
      }
    return { events, failed: [...new Set(blocks.flatMap((b) => b.failed))] };
  }, [blocks]);

  if (!enabledKey || !blocks.length) return { events: [] as LinkedEvent[], failed: [] as string[], loading: !!enabledKey && loading, refresh };
  return { ...merged, loading, refresh };
}

/** "2026-09" months from `from` to `to` (inclusive), for useLinkedEvents' span. */
export function monthsBetween(from: string, to: string) {
  const out: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7) && out.length < 24; m = shiftMonth(m, 1)) out.push(m);
  return out;
}
