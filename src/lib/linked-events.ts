import ICAL from "ical.js";

// Reads an outside calendar's subscription link (Google, iCloud, …) and
// returns its events between two dates, with repeating events expanded.

export type LinkedEvent = {
  calendarId: string;
  title: string;
  allDay: boolean;
  start: string; // all-day: "YYYY-MM-DD"; timed: ISO timestamp
  end: string; // exclusive
  location: string;
  notes: string;
  eventId?: string; // Google events only, for editing
  recurring?: boolean; // one repeat of a repeating Google event
};

/** webcal:// links are just https:// links for calendar apps. */
export function normalizeCalendarUrl(url: string) {
  return url.trim().replace(/^webcals?:\/\//i, "https://");
}

const pad = (n: number) => String(n).padStart(2, "0");
const dateOnly = (t: ICAL.Time) => `${t.year}-${pad(t.month)}-${pad(t.day)}`;

export async function fetchCalendarText(url: string) {
  const res = await fetch(normalizeCalendarUrl(url), {
    next: { revalidate: 300 }, // re-check each calendar at most every 5 minutes
    headers: { "User-Agent": "Tagged calendar reader" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Calendar returned ${res.status}`);
  const text = await res.text();
  if (!text.includes("BEGIN:VCALENDAR")) throw new Error("Not a calendar link");
  return text;
}

export function parseEvents(
  calendarId: string,
  text: string,
  rangeStart: Date,
  rangeEnd: Date,
): LinkedEvent[] {
  const root = new ICAL.Component(ICAL.parse(text));
  for (const tz of root.getAllSubcomponents("vtimezone")) {
    ICAL.TimezoneService.register(tz);
  }

  // Edited copies of single repeats ("moved this Tuesday's meeting") are
  // separate entries that point back at the main event.
  const main = new Map<string, ICAL.Event>();
  const loose: ICAL.Event[] = [];
  const vevents = root.getAllSubcomponents("vevent");
  for (const v of vevents) {
    if (!v.hasProperty("recurrence-id")) main.set(String(v.getFirstPropertyValue("uid")), new ICAL.Event(v));
  }
  for (const v of vevents) {
    if (!v.hasProperty("recurrence-id")) continue;
    const parent = main.get(String(v.getFirstPropertyValue("uid")));
    if (parent) parent.relateException(v);
    else loose.push(new ICAL.Event(v));
  }

  const out: LinkedEvent[] = [];
  const add = (item: ICAL.Event, start: ICAL.Time, end: ICAL.Time) => {
    if (item.component.getFirstPropertyValue("status") === "CANCELLED") return;
    const allDay = start.isDate;
    let endStr = allDay ? dateOnly(end) : end.toJSDate().toISOString();
    const startStr = allDay ? dateOnly(start) : start.toJSDate().toISOString();
    if (allDay && endStr <= startStr) {
      const next = start.clone();
      next.adjust(1, 0, 0, 0);
      endStr = dateOnly(next);
    }
    out.push({
      calendarId,
      title: item.summary || "(No title)",
      allDay,
      start: startStr,
      end: endStr,
      location: item.location ?? "",
      notes: item.description ?? "",
    });
  };

  const inRange = (start: ICAL.Time, end: ICAL.Time) =>
    start.toJSDate() < rangeEnd && end.toJSDate() > rangeStart;

  for (const event of [...main.values(), ...loose]) {
    if (!event.startDate) continue;
    if (!event.isRecurring()) {
      const end = event.endDate ?? event.startDate;
      if (inRange(event.startDate, end)) add(event, event.startDate, end);
      continue;
    }
    // Walk the repeats until we pass the end of the range.
    const it = event.iterator();
    const skipBefore = new Date(rangeStart.getTime() - 40 * 86_400_000);
    for (let i = 0, next = it.next(); next && i < 50_000; i++, next = it.next()) {
      const when = next.toJSDate();
      if (when >= rangeEnd) break;
      if (when < skipBefore) continue; // too early to matter; skip the details
      const d = event.getOccurrenceDetails(next);
      if (inRange(d.startDate, d.endDate)) add(d.item, d.startDate, d.endDate);
    }
  }
  return out;
}
