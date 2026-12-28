// What the Lists layout's smart lists hold. Shared by the Projects
// page (`projects/lists.tsx`) and the computer menu, so their counts always match.
import { daysFromToday, todayISO } from "./dates";
import type { Card, Item, MaintenanceItem, Person, Status, Todo } from "./types";

export const ACTIVE_STATUSES: Status[] = ["doing", "todo", "on_hold"];

/** The day a project belongs to in Today / Upcoming: a late due date wins, then its When day
 *  (a past When stays in Today), then whichever of When and due comes first. */
export function cardDay(c: Card, today = todayISO()): string | null {
  if (c.due_date && c.due_date < today) return c.due_date;
  if (c.when_on) {
    if (c.when_on <= today) return today;
    return c.due_date && c.due_date < c.when_on ? c.due_date : c.when_on;
  }
  return c.due_date;
}

/** In This Evening: set for the evening, its When day is today, and it isn't late. */
export function isEvening(c: Card, today = todayISO()): boolean {
  return !!c.when_evening && c.when_on === today && !(c.due_date && c.due_date < today);
}

/** Steps and sub-tasks with a When day of today or earlier, still open, on a live project
 *  (the person filter goes by the project's person), oldest day first. */
export function stepsForToday(items: Item[], cards: Card[], person: Person | null, today = todayISO()): Item[] {
  const live = new Map(
    cards
      .filter((c) => !c.archived_at && c.status !== "done" && (!person || c.assignee === person || c.assignee === "both"))
      .map((c) => [c.id, c]),
  );
  return items
    .filter((i) => i.when_on && i.when_on <= today && !i.done && !i.is_heading && live.has(i.card_id))
    .sort((a, b) => a.when_on!.localeCompare(b.when_on!) || a.position - b.position);
}

/** An Area's to-dos with a When day of today or earlier, still open (shared, no person). */
export function todosForToday(todos: Todo[], today = todayISO()): Todo[] {
  return todos.filter((t) => !t.done && t.when_on && t.when_on <= today).sort((a, b) => a.when_on!.localeCompare(b.when_on!) || a.position - b.position);
}

export function listBuckets(cards: Card[], maintenance: MaintenanceItem[], person: Person | null, items: Item[] = [], todos: Todo[] = []) {
  const today = todayISO();
  const mine = (c: Card) => !person || c.assignee === person || c.assignee === "both";
  const live = cards.filter((c) => !c.archived_at && mine(c));
  const active = live.filter((c) => ACTIVE_STATUSES.includes(c.status));
  // Things' rules: anything with a due date, or a When day still to come,
  // lives in Today or Upcoming, never in Anytime or Someday (a Someday project with a date too).
  // Anytime is what's ready to work on now (no due date; a When day of today keeps its ★);
  // Someday is what's undated and not committed to yet.
  const dated = (c: Card) => !!c.due_date || (!!c.when_on && c.when_on > today);
  const scheduled = live.filter((c) => ACTIVE_STATUSES.includes(c.status) || (c.status === "someday" && dated(c)));
  const todayCards = scheduled.filter((c) => (cardDay(c, today) ?? "9999") <= today);
  const upcomingCards = scheduled.filter((c) => (cardDay(c, today) ?? "") > today);
  const anytime = active.filter((c) => !dated(c));
  const someday = live.filter((c) => c.status === "someday" && !dated(c));
  const maintToday = maintenance.filter((m) => m.next_due && m.next_due <= today);
  const maintDue = maintenance.filter((m) => m.next_due && daysFromToday(m.next_due) < 7);
  const stepsToday = stepsForToday(items, cards, person, today);
  const todosToday = todosForToday(todos, today);
  return {
    active,
    /** Everything that can sit on a day: active projects, and Someday ones with a date. */
    scheduled,
    anytime,
    todayCards,
    upcomingCards,
    someday,
    maintToday,
    maintDue,
    stepsToday,
    todosToday,
    counts: {
      today: todayCards.length + maintToday.length + stepsToday.length + todosToday.length,
      upcoming: upcomingCards.filter((c) => daysFromToday(cardDay(c, today)!) < 7).length,
      anytime: anytime.length,
      someday: someday.length + todos.filter((t) => !t.done && t.someday).length,
      maintenance: maintDue.length,
    },
    todayLate: todayCards.some((c) => (c.due_date ?? "9999") < today) || maintToday.some((m) => m.next_due < today),
  };
}

// The lists' colors and order, the same on the Projects page and in the menu.
export const LIST_COLORS = {
  today: "var(--yellow)",
  upcoming: "var(--red)",
  anytime: "var(--subtle)",
  someday: "var(--flamingo)",
  logbook: "var(--green)",
  maintenance: "var(--peach)",
  calendar: "var(--teal)",
} as const;
