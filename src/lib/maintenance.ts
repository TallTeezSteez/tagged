// Small helpers for the Maintenance board and item window.
// Scheduling only: nothing here records cost, mileage, or a service history.

import { addInterval, dayDate, daysFromToday, fromISO, shortDate, todayISO, type MaintenanceTone } from "@/lib/dates";
import type { IntervalUnit, MaintenanceItem } from "@/lib/types";

/** "13 days late", "1 day late", "Due today", "Tomorrow", "In 6 days" */
export function countdown(nextDue: string) {
  const days = daysFromToday(nextDue);
  if (days < -1) return `${-days} days late`;
  if (days === -1) return "1 day late";
  if (days === 0) return "Due today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

/** The date next to the countdown: "Thu, Oct 1" when it's this week, "Oct 14" otherwise. */
export function countdownDate(nextDue: string, tone: MaintenanceTone) {
  return tone === "soon" ? dayDate(nextDue) : shortDate(nextDue);
}

/** "month", "6 months", "year" */
export function intervalWord(count: number, unit: IntervalUnit) {
  return count === 1 ? unit.slice(0, -1) : `${count} ${unit}`;
}

/** Where the last interval started: the last done date, or (never done) one interval
 * before the first due date. */
function intervalStart(item: Pick<MaintenanceItem, "last_done" | "next_due" | "interval_count" | "interval_unit">) {
  return item.last_done ?? addInterval(item.next_due, -item.interval_count, item.interval_unit);
}

/** How far through its interval an item is, 0 to 1 (1 once it's due or late). */
export function intervalProgress(
  item: Pick<MaintenanceItem, "last_done" | "next_due" | "interval_count" | "interval_unit">,
) {
  const start = fromISO(intervalStart(item)).getTime();
  const end = fromISO(item.next_due).getTime();
  const now = fromISO(todayISO()).getTime();
  if (end <= start) return now >= end ? 1 : 0;
  return Math.min(1, Math.max(0, (now - start) / (end - start)));
}

/** The next three due dates worked out from the schedule. When it's late, the first one
 * is where it would land if it were done today. */
export function nextThreeDue(item: Pick<MaintenanceItem, "next_due" | "interval_count" | "interval_unit">) {
  const late = daysFromToday(item.next_due) < 0;
  const first = late ? addInterval(todayISO(), item.interval_count, item.interval_unit) : item.next_due;
  const step = `+${intervalWord(item.interval_count, item.interval_unit)}`;
  const second = addInterval(first, item.interval_count, item.interval_unit);
  const third = addInterval(second, item.interval_count, item.interval_unit);
  return [
    { date: first, note: late ? "if done today" : "next" },
    { date: second, note: step },
    { date: third, note: step },
  ];
}

/** "Tue, Oct 27" */
export function weekdayDate(iso: string) {
  return fromISO(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}
