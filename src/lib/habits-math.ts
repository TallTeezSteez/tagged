import { TIME_ZONE } from "@/lib/people";
// Habits' rules in one plain file (no "use client"), shared by the Habits screens, Today,
// Statistics and the reminder sender on the server.

export type Habit = {
  id: string;
  owner: string;
  name: string;
  icon: string;
  icon_path: string | null;
  frequency: "daily" | "weekly" | "interval";
  /** Weekdays it's on for a daily habit: 0 Monday … 6 Sunday. */
  days: number[];
  per_week: number;
  every_days: number;
  goal_kind: "all" | "amount";
  goal_amount: number;
  goal_unit: string;
  check_mode: "auto" | "manual" | "all";
  record_step: number;
  start_date: string;
  goal_days: number | null;
  section: string;
  reminders: string[];
  constant_reminder: boolean;
  checkin_style: "check" | "icon";
  shared: boolean;
  archived_at: string | null;
  position: number;
  created_at: string;
};

export type HabitCheck = { habit_id: string; day: string; amount: number; done: boolean; note: string; by_user: string | null; updated_at?: string };

export const SECTIONS = ["Morning", "Afternoon", "Night", "Others"];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function parse(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}
export function shiftDay(day: string, n: number) {
  const d = parse(day);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}
/** 0 Monday … 6 Sunday. */
export function weekday(day: string) {
  return (parse(day).getUTCDay() + 6) % 7;
}
export function daysBetween(a: string, b: string) {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);
}
/** The Monday of the week a day is in. */
export function mondayOf(day: string) {
  return shiftDay(day, -weekday(day));
}

/** Is the habit on for this day? (A weekly habit counts every day; it's done by the count.) */
export function isScheduled(h: Pick<Habit, "frequency" | "days" | "every_days" | "start_date">, day: string) {
  if (day < h.start_date) return false;
  if (h.frequency === "daily") return h.days.includes(weekday(day));
  if (h.frequency === "interval") return daysBetween(h.start_date, day) % Math.max(1, h.every_days) === 0;
  return true;
}

export function checkMap(checks: HabitCheck[]) {
  const m = new Map<string, HabitCheck>();
  for (const c of checks) m.set(`${c.habit_id}|${c.day}`, c);
  return m;
}

export function isDone(map: Map<string, HabitCheck>, habitId: string, day: string) {
  return !!map.get(`${habitId}|${day}`)?.done;
}

/** A weekly habit already has its count this week, so the rest of the week is off. */
export function weekFull(h: Habit, map: Map<string, HabitCheck>, day: string) {
  if (h.frequency !== "weekly") return false;
  const mon = mondayOf(day);
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const d = shiftDay(mon, i);
    if (d !== day && isDone(map, h.id, d)) n++;
  }
  return n >= h.per_week;
}

/** Due today and not done yet. */
export function dueOn(h: Habit, map: Map<string, HabitCheck>, day: string) {
  return !h.archived_at && isScheduled(h, day) && !isDone(map, h.id, day) && !weekFull(h, map, day);
}

/** Days in a row it was kept: each scheduled day back from today (today counts once done,
 *  and doesn't break the run while it's still open). Weekly habits count done days. */
export function streak(h: Habit, map: Map<string, HabitCheck>, today: string) {
  let n = 0;
  let day = today;
  for (let i = 0; i < 1000; i++) {
    if (day < h.start_date) break;
    const done = isDone(map, h.id, day);
    if (h.frequency === "weekly") {
      if (done) n++;
      else if (day !== today && !weekFull(h, map, day) && weekday(day) === 6 && !metWeek(h, map, day)) break;
    } else if (isScheduled(h, day)) {
      if (done) n++;
      else if (day !== today) break;
    }
    day = shiftDay(day, -1);
  }
  return n;
}
function metWeek(h: Habit, map: Map<string, HabitCheck>, sunday: string) {
  const mon = mondayOf(sunday);
  let n = 0;
  for (let i = 0; i < 7; i++) if (isDone(map, h.id, shiftDay(mon, i))) n++;
  return n >= h.per_week;
}

export function totalDone(checks: HabitCheck[], habitId: string) {
  return checks.filter((c) => c.habit_id === habitId && c.done).length;
}

/** Check-ins this month and how many of the scheduled days so far were kept. */
export function monthStats(h: Habit, map: Map<string, HabitCheck>, month: string, today: string) {
  let done = 0;
  let due = 0;
  for (let d = `${month}-01`; d.startsWith(month) && d <= today; d = shiftDay(d, 1)) {
    if (isDone(map, h.id, d)) done++;
    if (h.frequency === "weekly" ? false : isScheduled(h, d)) due++;
  }
  if (h.frequency === "weekly") {
    const weeks = Math.max(1, Math.ceil((Number(today.slice(8, 10)) || 1) / 7));
    due = weeks * h.per_week;
  }
  return { done, rate: due ? Math.min(100, Math.round((done / due) * 100)) : 0 };
}

export function scheduleLabel(h: Habit) {
  if (h.frequency === "weekly") return `${h.per_week} times a week`;
  if (h.frequency === "interval") return h.every_days === 1 ? "Every day" : `Every ${h.every_days} days`;
  const d = [...h.days].sort();
  if (d.length === 7) return "Daily";
  if (d.join() === "0,1,2,3,4") return "Weekdays";
  if (d.join() === "5,6") return "Weekends";
  return d.map((x) => WEEKDAYS[x]).join(" · ");
}

export function goalLabel(h: Habit) {
  return h.goal_kind === "amount" ? `${fmtAmount(h.goal_amount)}${h.goal_unit ? ` ${h.goal_unit}` : ""} a day` : "";
}

export function fmtAmount(n: number) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/** "YYYY-MM-DD" and "HH:MM" right now in Mountain time (the reminder sender runs on a server
 *  in another zone). */
export function mountainNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return { day: `${get("year")}-${get("month")}-${get("day")}`, time: `${hour}:${get("minute")}` };
}

/** The reminder to send now, if any: the latest reminder time that has passed today, once
 *  (`key`), or for a constant reminder every 30 minutes after it until checked in (until 9 PM). */
export function reminderDue(
  h: Pick<Habit, "reminders" | "constant_reminder"> & { reminded_key?: string | null; last_reminded_at?: string | null },
  now: Date,
): { key: string } | null {
  const { day, time } = mountainNow(now);
  const passed = [...h.reminders].filter((t) => t <= time).sort();
  if (!passed.length) return null;
  const key = `${day} ${passed[passed.length - 1]}`;
  if (h.reminded_key !== key) return { key };
  if (h.constant_reminder && time <= "21:00" && h.last_reminded_at && now.getTime() - new Date(h.last_reminded_at).getTime() >= 30 * 60_000) return { key };
  return null;
}
