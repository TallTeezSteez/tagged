// Plain chore helpers shared by Today, Upcoming, Upkeep and Statistics (no "use client", so
// server code could use them too). Chores repeat on weekdays (0 = Monday ... 6 = Sunday) and
// each check is for one date.

import { addDays, fromISO } from "@/lib/dates";
import type { Chore, ChoreCheck, Person } from "@/lib/types";

/** 0 = Monday ... 6 = Sunday, the way chores store their days. */
export function choreDay(iso: string) {
  return (fromISO(iso).getDay() + 6) % 7;
}

/** The Monday on or before a date. */
export function mondayOf(iso: string) {
  return addDays(iso, -choreDay(iso));
}

/** A chore shows for a person when it's theirs or Both; no person shows them all. */
export const choreFor = (person: Person | null) => (c: Chore) => !person || c.assignee === person || c.assignee === "both";

/** The chores on a day, in their saved order. */
export function choresOn(chores: Chore[], iso: string, person: Person | null = null) {
  const d = choreDay(iso);
  return chores.filter((c) => c.weekdays.includes(d) && choreFor(person)(c));
}

export function checkedSet(checks: ChoreCheck[]) {
  return new Set(checks.map((k) => `${k.chore_id}|${k.done_on}`));
}

/** Done and planned chore days from `from` to `to` (inclusive), and how many were missed
 *  (planned before today and not checked). */
export function choreCounts(chores: Chore[], checks: ChoreCheck[], from: string, to: string, today: string, person: Person | null = null) {
  const done = checkedSet(checks);
  let planned = 0;
  let checked = 0;
  let missed = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const c of choresOn(chores, d, person)) {
      planned++;
      if (done.has(`${c.id}|${d}`)) checked++;
      else if (d < today) missed++;
    }
  }
  return { planned, done: checked, missed };
}
