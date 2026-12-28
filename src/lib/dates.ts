// Dates are stored as "YYYY-MM-DD" and always read in the phone's local time.

export function toISO(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromISO(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO() {
  return toISO(new Date());
}

export function addDays(iso: string, days: number) {
  const d = fromISO(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

export function daysFromToday(iso: string) {
  const ms = fromISO(iso).getTime() - fromISO(todayISO()).getTime();
  return Math.round(ms / 86_400_000);
}

function fmt(d: Date, opts: Intl.DateTimeFormatOptions) {
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-US", {
    ...opts,
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** "Oct 10" */
export function shortDate(iso: string) {
  return fmt(fromISO(iso), { month: "short", day: "numeric" });
}

/** "Sat, Oct 10" */
export function dayDate(iso: string) {
  return fmt(fromISO(iso), { weekday: "short", month: "short", day: "numeric" });
}

/** "Sep 19" from a timestamp */
export function shortTimestamp(ts: string) {
  return shortDate(toISO(new Date(ts)));
}

/** "Today 3:14 PM", "Yesterday 9:02 AM", or "Sep 22" (with the year if not this year), in local time. */
export function historyTimestamp(ts: string) {
  const d = new Date(ts);
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86_400_000);
  if (days !== 0 && days !== 1) return shortDate(toISO(d));
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${days === 0 ? "Today" : "Yesterday"} ${time}`;
}

export type DueTone = "overdue" | "soon" | "later" | "done";

/** The due line shown on a card, e.g. "Overdue · Sep 21" or "Due Fri, Sep 25". */
export function dueLabel(card: {
  status: string;
  due_date: string | null;
  completed_at: string | null;
}): { text: string; tone: DueTone } | null {
  if (card.status === "done") {
    return card.completed_at
      ? { text: `Done ${shortTimestamp(card.completed_at)}`, tone: "done" }
      : null;
  }
  if (!card.due_date) return null;
  const days = daysFromToday(card.due_date);
  if (days < 0) return { text: `Overdue · ${shortDate(card.due_date)}`, tone: "overdue" };
  if (days === 0) return { text: "Due today", tone: "soon" };
  if (days === 1) return { text: "Due tomorrow", tone: "soon" };
  if (days < 7) return { text: `Due ${dayDate(card.due_date)}`, tone: "soon" };
  return { text: `Due ${shortDate(card.due_date)}`, tone: "later" };
}

/** Parse "10/10/2026" (or 10/10/26, 10-10-2026) into "2026-10-10". */
export function parseTyped(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  let year = Number(m[3]);
  if (year < 100) year += 2000;
  const d = new Date(year, month - 1, day);
  if (d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return toISO(d);
}

/** "10/10/2026" */
export function typedDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${m}/${d}/${y}`;
}

/** Roll a date forward by a repeat interval. Jan 31 + 1 month = Feb 28. */
export function addInterval(
  iso: string,
  count: number,
  unit: "days" | "weeks" | "months" | "years",
) {
  if (unit === "days") return addDays(iso, count);
  if (unit === "weeks") return addDays(iso, count * 7);
  const d = fromISO(iso);
  const months = unit === "months" ? count : count * 12;
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d.getDate(), lastDay));
  return toISO(target);
}

export type MaintenanceTone = "overdue" | "soon" | "later";

/** Overdue, due within the next 7 days, or later. */
export function maintenanceTone(nextDue: string): MaintenanceTone {
  const days = daysFromToday(nextDue);
  if (days < 0) return "overdue";
  if (days < 7) return "soon";
  return "later";
}

/** "8 days overdue", "Due tomorrow", "Due Saturday", "Due Oct 15" */
export function maintenanceDueLabel(nextDue: string) {
  const days = daysFromToday(nextDue);
  if (days < -1) return `${-days} days overdue`;
  if (days === -1) return "1 day overdue";
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days < 7)
    return `Due ${fromISO(nextDue).toLocaleDateString("en-US", { weekday: "long" })}`;
  return `Due ${shortDate(nextDue)}`;
}

/** "Sun, Sep 20, 2026" */
export function longDate(iso: string) {
  return fromISO(iso).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
