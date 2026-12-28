"use client";

import { useState } from "react";
import { clockTime, type OpenEvent } from "@/lib/calendar-events";
import type { LinkedEvent } from "@/lib/linked-events";
import { addDays, fromISO, longDate, toISO, todayISO } from "@/lib/dates";
import { useStore } from "@/lib/store";
import {
  calendarColor,
  calendarSource,
  personName,
  taggedEventTime,
  type EventFields,
  type EventTime,
  type LinkedCalendar,
} from "@/lib/types";
import { CheckIcon } from "./icons";
import { Sheet } from "./sheet";
import { Switch } from "./switch";

export type EventSheetTarget = { mode: "new"; day: string } | { mode: "open"; open: OpenEvent };

const input =
  "w-full min-w-0 rounded-lg border border-line bg-panel px-4 py-3 text-base outline-none focus:border-accent";
const label = "mb-1.5 block text-sm font-semibold text-muted";

/** "HH:MM" in local time */
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** Local date + "HH:MM" → ISO timestamp */
function stamp(day: string, time: string) {
  const d = fromISO(day);
  const [h, m] = time.split(":").map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

type Draft = {
  title: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string; // the last day, for all-day events
  endTime: string;
  location: string;
  notes: string;
};

function draftFrom(t: EventTime, title = "", location = "", notes = ""): Draft {
  if (t.allDay) {
    return {
      title,
      allDay: true,
      startDate: t.start,
      endDate: addDays(t.end, -1),
      startTime: "09:00",
      endTime: "10:00",
      location,
      notes,
    };
  }
  const start = new Date(t.start);
  const end = new Date(t.end);
  return {
    title,
    allDay: false,
    startDate: toISO(start),
    startTime: hhmm(start),
    endDate: toISO(end),
    endTime: hhmm(end),
    location,
    notes,
  };
}

function newDraft(day: string): Draft {
  // Today: the next whole hour. Other days: 9 AM.
  const start = day === todayISO() ? new Date() : stamp(day, "09:00");
  if (day === todayISO()) start.setHours(start.getHours() + 1, 0, 0, 0);
  const end = new Date(+start + 3_600_000);
  return draftFrom({ allDay: false, start: start.toISOString(), end: end.toISOString() });
}

/** Where a saved event lives now. */
type Source =
  | { kind: "tagged"; id: string }
  | { kind: "google"; calendarId: string; eventId: string; recurring: boolean };

/** Create, edit, move or delete an event, or just show one from a view-only calendar. */
export function EventSheet({
  target,
  onClose,
  onGoogleChanged,
}: {
  target: EventSheetTarget;
  onClose: () => void;
  onGoogleChanged: () => void;
}) {
  const { linkedCalendars } = useStore();
  const open = target.mode === "open" ? target.open : null;
  const cal = open?.kind === "linked" ? linkedCalendars.find((c) => c.id === open.event.calendarId) : undefined;

  if (open?.kind === "linked" && !(cal?.google_calendar_id && cal.google_can_edit && open.event.eventId)) {
    return <ViewOnly event={open.event} calendar={cal} onClose={onClose} />;
  }
  return <EventForm target={target} onClose={onClose} onGoogleChanged={onGoogleChanged} />;
}

function EventForm({
  target,
  onClose,
  onGoogleChanged,
}: {
  target: EventSheetTarget;
  onClose: () => void;
  onGoogleChanged: () => void;
}) {
  const { linkedCalendars, actions } = useStore();
  const open = target.mode === "open" ? target.open : null;

  const source: Source | null =
    open?.kind === "tagged"
      ? { kind: "tagged", id: open.event.id }
      : open?.kind === "linked"
        ? {
            kind: "google",
            calendarId: open.event.calendarId,
            eventId: open.event.eventId!,
            recurring: !!open.event.recurring,
          }
        : null;

  const [draft, setDraft] = useState<Draft>(() =>
    open?.kind === "tagged"
      ? draftFrom(taggedEventTime(open.event), open.event.title, open.event.location, open.event.notes)
      : open?.kind === "linked"
        ? draftFrom(open.event, open.event.title, open.event.location, open.event.notes)
        : newDraft(target.mode === "new" ? target.day : todayISO()),
  );
  const [saveTo, setSaveTo] = useState(source?.kind === "google" ? source.calendarId : "tagged");
  const [status, setStatus] = useState<{ busy?: boolean; error?: string }>({});

  const googleCalendars = linkedCalendars.filter((c) => c.google_calendar_id && c.google_can_edit);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  // Moving the start keeps the event just as long.
  function setStart(date: string, time: string) {
    if (draft.allDay) {
      const days = Math.round((+fromISO(draft.endDate) - +fromISO(draft.startDate)) / 86_400_000);
      return set({ startDate: date, startTime: time, endDate: addDays(date, Math.max(0, days)) });
    }
    const length = +stamp(draft.endDate, draft.endTime) - +stamp(draft.startDate, draft.startTime);
    const end = new Date(+stamp(date, time) + Math.max(0, length));
    set({ startDate: date, startTime: time, endDate: toISO(end), endTime: hhmm(end) });
  }

  function fields(): EventFields | string {
    if (!draft.title.trim()) return "Give it a title.";
    if (!draft.startDate || !draft.endDate) return "Pick a date.";
    const base = { title: draft.title.trim(), location: draft.location, notes: draft.notes };
    if (draft.allDay) {
      if (draft.endDate < draft.startDate) return "It ends before it starts.";
      return { ...base, allDay: true, start: draft.startDate, end: addDays(draft.endDate, 1) };
    }
    if (!draft.startTime || !draft.endTime) return "Pick a time.";
    const start = stamp(draft.startDate, draft.startTime);
    const end = stamp(draft.endDate, draft.endTime);
    if (end < start) return "It ends before it starts.";
    return { ...base, allDay: false, start: start.toISOString(), end: end.toISOString() };
  }

  async function google(body: object) {
    const res = await fetch("/api/google/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) throw new Error(data?.error ?? "Couldn't reach Google. Check your connection and try again.");
  }

  async function run(work: () => Promise<void>) {
    setStatus({ busy: true });
    try {
      await work();
      onClose();
    } catch (e) {
      setStatus({ error: e instanceof Error ? e.message : "That didn't save." });
    } finally {
      if (source?.kind === "google" || saveTo !== "tagged") onGoogleChanged();
    }
  }

  function save() {
    const f = fields();
    if (typeof f === "string") return setStatus({ error: f });
    const googleFrom = source?.kind === "google" ? source : undefined;
    run(async () => {
      if (saveTo === "tagged") {
        if (source?.kind === "tagged") {
          await actions.updateEvent(source.id, f);
        } else if (await actions.createEvent(f)) {
          // Moved here from Google: remove the Google copy.
          if (googleFrom) await google({ action: "delete", from: googleFrom });
        }
      } else if (source?.kind === "tagged") {
        // Moved from Tagged to Google: add it there first, then remove it here.
        await google({ action: "save", calendarId: saveTo, fields: f });
        await actions.deleteEvent(source.id);
      } else {
        await google({ action: "save", calendarId: saveTo, fields: f, from: googleFrom });
      }
    });
  }

  function remove() {
    if (!source) return;
    const repeatNote = source.kind === "google" && source.recurring ? " Only this one is deleted; the others stay." : "";
    if (!confirm(`Delete "${draft.title || "this event"}"?${repeatNote}`)) return;
    run(async () => {
      if (source.kind === "tagged") await actions.deleteEvent(source.id);
      else await google({ action: "delete", from: source });
    });
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={source ? "Edit event" : "New event"}
      action={
        <button
          type="button"
          onClick={save}
          disabled={status.busy}
          className="bg-accent hover:bg-accent-hover text-accent-ink min-h-11 rounded-md px-5 font-semibold"
        >
          {status.busy ? "Saving…" : "Save"}
        </button>
      }
    >
      <label className={label} htmlFor="event-title">
        Title
      </label>
      <input
        id="event-title"
        value={draft.title}
        autoFocus={!source}
        onChange={(e) => set({ title: e.target.value })}
        placeholder="Dinner with friends"
        className={input}
      />

      <div className="mt-4 flex min-h-12 items-center justify-between">
        <span className="font-semibold">All day</span>
        <Switch on={draft.allDay} label="All day" onChange={(allDay) => set({ allDay })} />
      </div>

      <span className={`mt-3 ${label}`}>Starts</span>
      <div className="flex gap-2">
        <input
          type="date"
          aria-label="Start date"
          value={draft.startDate}
          onChange={(e) => e.target.value && setStart(e.target.value, draft.startTime)}
          className={input}
        />
        {!draft.allDay && (
          <input
            type="time"
            aria-label="Start time"
            value={draft.startTime}
            onChange={(e) => e.target.value && setStart(draft.startDate, e.target.value)}
            className={`${input} max-w-36`}
          />
        )}
      </div>

      <span className={`mt-3 ${label}`}>Ends</span>
      <div className="flex gap-2">
        <input
          type="date"
          aria-label="End date"
          value={draft.endDate}
          onChange={(e) => e.target.value && set({ endDate: e.target.value })}
          className={input}
        />
        {!draft.allDay && (
          <input
            type="time"
            aria-label="End time"
            value={draft.endTime}
            onChange={(e) => e.target.value && set({ endTime: e.target.value })}
            className={`${input} max-w-36`}
          />
        )}
      </div>

      <label className={`mt-4 ${label}`} htmlFor="event-location">
        Location
      </label>
      <input
        id="event-location"
        value={draft.location}
        onChange={(e) => set({ location: e.target.value })}
        placeholder="Add a place"
        className={input}
      />

      <label className={`mt-4 ${label}`} htmlFor="event-notes">
        Notes
      </label>
      <textarea
        id="event-notes"
        rows={3}
        value={draft.notes}
        onChange={(e) => set({ notes: e.target.value })}
        placeholder="Add notes"
        className={`${input} resize-y`}
      />

      <span className={`mt-4 ${label}`}>Calendar</span>
      <div className="divide-y divide-line rounded-lg border border-line">
        <CalendarChoice
          label="Tagged"
          sub="Shows in Apple Calendar through the Tagged feed"
          dot="bg-accent"
          chosen={saveTo === "tagged"}
          onPick={() => setSaveTo("tagged")}
        />
        {googleCalendars.map((c) => (
          <CalendarChoice
            key={c.id}
            label={c.name}
            sub={`${personName(c.owner)} · Google`}
            dot={calendarColor(c.color).dot}
            chosen={saveTo === c.id}
            onPick={() => setSaveTo(c.id)}
          />
        ))}
      </div>
      {googleCalendars.length === 0 && (
        <p className="mt-2 text-sm text-muted">
          To save events to Google Calendar, connect it in Settings.
        </p>
      )}
      {source?.kind === "google" && source.recurring && (
        <p className="mt-3 text-sm text-muted">
          This event repeats. Changes here only affect this one.
        </p>
      )}

      {status.error && <p className="mt-3 text-err">{status.error}</p>}

      {source && (
        <button
          type="button"
          onClick={remove}
          disabled={status.busy}
          className="bg-surface/50 border border-line-soft mt-4 min-h-12 w-full rounded-md font-semibold text-err"
        >
          Delete event
        </button>
      )}
    </Sheet>
  );
}

function CalendarChoice({
  label,
  sub,
  dot,
  chosen,
  onPick,
}: {
  label: string;
  sub: string;
  dot: string;
  chosen: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={chosen}
      onClick={onPick}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left"
    >
      <span className={`size-3 shrink-0 rounded-pill ${dot}`} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{label}</span>
        <span className="block truncate text-sm text-muted">{sub}</span>
      </span>
      {chosen && <CheckIcon className="size-5 shrink-0 text-accent" />}
    </button>
  );
}

/** "Sat, Oct 10, 2026 · 3:00 – 4:00 PM" or "Sat, Oct 10 – Mon, Oct 12, 2026 · All day" */
function whenLabel(t: EventTime) {
  if (t.allDay) {
    const last = addDays(t.end, -1);
    return `${longDate(t.start)}${last > t.start ? ` – ${longDate(last)}` : ""} · All day`;
  }
  const start = new Date(t.start);
  const end = new Date(t.end);
  const sameDay = toISO(start) === toISO(end);
  return sameDay
    ? `${longDate(toISO(start))} · ${clockTime(t.start)} – ${clockTime(t.end)}`
    : `${longDate(toISO(start))} ${clockTime(t.start)} – ${longDate(toISO(end))} ${clockTime(t.end)}`;
}

function ViewOnly({
  event,
  calendar,
  onClose,
}: {
  event: LinkedEvent;
  calendar?: LinkedCalendar;
  onClose: () => void;
}) {
  const source = calendar ? calendarSource(calendar) : "Calendar";
  const note =
    source === "iCloud"
      ? "This is an iCloud event. To change it, use Apple Calendar."
      : calendar?.google_calendar_id
        ? "You can only view this Google calendar, so change it in Google Calendar."
        : source === "Google"
          ? "This Google calendar is linked by its link, so Tagged can only show it. Change it in Google Calendar, or connect Google in Settings to edit here."
          : `This calendar is view-only in Tagged. To change it, use ${source === "Outlook" ? "Outlook" : "the calendar it came from"}.`;

  return (
    <Sheet open onClose={onClose} title="Event">
      <h3 className="text-2xl font-semibold break-words">{event.title}</h3>
      <p className="mt-1 text-muted">{whenLabel(event)}</p>
      {calendar && (
        <p className="mt-3 flex items-center gap-2 font-semibold">
          <span className={`size-3 rounded-pill ${calendarColor(calendar.color).dot}`} />
          {calendar.name}
        </p>
      )}
      {event.location && (
        <>
          <span className={`mt-4 ${label}`}>Location</span>
          <p className="break-words whitespace-pre-wrap">{event.location}</p>
        </>
      )}
      {event.notes && (
        <>
          <span className={`mt-4 ${label}`}>Notes</span>
          <p className="break-words whitespace-pre-wrap">{event.notes}</p>
        </>
      )}
      <p className="mt-5 rounded-lg bg-well p-4 text-[15px] text-muted">{note}</p>
      <button
        type="button"
        onClick={onClose}
        className="bg-surface/50 border border-line-soft mt-4 min-h-13 w-full rounded-md text-lg font-semibold text-ink"
      >
        Done
      </button>
    </Sheet>
  );
}
