import { P1, P2, NAME1, NAME2 } from "@/lib/people";
import { BACKGROUND_SCENES, sceneBackground } from "./scenes";
// "someday" is shown as Backlog and "todo" as Up Next; the stored names stay as they are.
export type Status = "someday" | "todo" | "doing" | "on_hold" | "done";
export type Assignee = "one" | "two" | "both";
export type Priority = "high" | "medium" | "low";

export type Folder = {
  id: string;
  name: string;
  emoji: string | null;
  position: number;
  /** Categories put on the Area: projects added to it later get them (area_categories). */
  category_ids?: string[];
};

export type Card = {
  id: string;
  title: string;
  notes: string;
  status: Status;
  due_date: string | null; // "YYYY-MM-DD"
  assignee: Assignee | null;
  priority: Priority | null;
  obsidian_url: string | null; // "obsidian://..."
  drive_url: string | null; // "https://drive.google.com/..." or "https://docs.google.com/..."
  folder_id: string | null;
  /** With no Area: the Area it sits right after in Home's one list (null: at the top). The home_after migration. */
  home_after?: string | null;
  position: number;
  completed_at: string | null;
  archived_at: string | null;
  created_at: string;
  /** Kept current by the database on every change (projects_board migration). */
  updated_at?: string;
  /** Project budget in dollars; undefined until the project_expenses_and_headings migration. */
  budget?: number | null;
  /** Repeats every N units once marked Done; undefined until the repeating_cards migration. */
  repeat_count?: number | null;
  repeat_unit?: "days" | "weeks" | "months" | "years" | null;
  /** "When" (like Things): the day it shows in Today; undefined until the card_when migration. */
  when_on?: string | null;
  /** In This Evening on its when_on day. */
  when_evening?: boolean;
  /** When to send a reminder notification (item_reminders migration), or null. */
  remind_at?: string | null;
  /** The login it's private to (only they can see it), or null (shared). private_projects migration. */
  private_to?: string | null;
  /** A time on the due date ("14:30:00"), and a start for Duration (start → due); matrix_and_dates migration. */
  due_time?: string | null;
  start_date?: string | null;
  start_time?: string | null;
  /** The reminder repeats every 30 minutes until it's done. */
  remind_constant?: boolean;
  /** Repeats on the next weekday (Monday to Friday) instead of every N days. */
  repeat_weekdays?: boolean;
};

// A step on a card (parent_id null) or a sub-task of a step.
export type Item = {
  id: string;
  card_id: string;
  parent_id: string | null;
  title: string;
  details: string;
  done: boolean;
  position: number;
  /** A heading that groups the steps under it (never counts as a step). */
  is_heading?: boolean;
  /** The day it shows in Today (step_when migration), or null. */
  when_on?: string | null;
  /** When to send a reminder notification (item_reminders migration), or null. */
  remind_at?: string | null;
  /** A step's own Obsidian and Drive links; undefined until the step_links_and_buys migration. */
  obsidian_url?: string | null;
  drive_url?: string | null;
};

/** Money we spent (the expenses table), usually for a Projects card. */
export type Expense = {
  id: string;
  card_id: string | null;
  store: string;
  amount: number;
  spent_on: string; // "YYYY-MM-DD"
  category: string;
  paid_by: "one" | "two" | null;
  note: string;
  receipt_path: string | null;
  created_at: string;
  /** The Finance spending category it counts toward (finance migration); null: worked out. */
  budget_category?: string | null;
  /** Where its photo sits on the home server (Receipts share), once copied. */
  server_path?: string | null;
  server_copied_at?: string | null;
  /** When Tagged deleted its own copy of the photo (the home server keeps it). */
  receipt_removed_at?: string | null;
  /** A business write-off (Finance → Taxes), and which business. */
  business?: boolean;
  business_name?: string | null;
  /** For an Area to-do (todo_extras migration). */
  todo_id?: string | null;
  /** A masked expense on a project private to the other person (amount, day and who paid only). */
  hidden?: boolean;
};

/** A quick capture waiting in the Inbox (the inbox_items table). */
export type InboxItem = {
  id: string;
  title: string;
  note: string;
  url: string | null;
  source: "app" | "iphone" | "brave" | "email" | "receipt" | "drift" | "updraft" | "ai" | "voice";
  sent_by: string | null;
  created_at: string;
};

export const EXPENSE_CATEGORIES = ["Materials", "Tools", "Labor", "Other"] as const;

// One thing to buy on a Projects card (the shopping_items table). Price is dollars with
// cents, or null when it isn't known yet; link is an https link or null.
export type ShoppingItem = {
  id: string;
  card_id: string;
  title: string;
  link: string | null;
  price: number | null;
  bought: boolean;
  position: number;
  /** The step it's for (still counted on the project); step_links_and_buys migration. */
  item_id?: string | null;
};

export type CardLinkReason = "paid_for_by" | "comes_after" | "blocked_by" | "related";

/** A to-do in an Area, like Things: not a project, just a checkbox item (the todos migration). */
export type Todo = {
  id: string;
  folder_id: string;
  title: string;
  notes: string;
  done: boolean;
  completed_at: string | null;
  when_on: string | null;
  /** This Evening (todo_when migration): its When day is today, in the evening. */
  when_evening?: boolean;
  /** In Someday (todo_when migration): not committed to yet, out of Anytime. */
  someday?: boolean;
  position: number;
  created_at?: string;
  /** When to send a reminder notification (item_reminders migration), or null. */
  remind_at?: string | null;
  /** Repeats (comments_templates_filters migration): checking it off makes the next one. */
  repeat_count?: number | null;
  repeat_unit?: "days" | "weeks" | "months" | "years" | null;
};

/** A sub-task on an Area to-do (todo_extras migration). */
export type TodoItem = {
  id: string;
  todo_id: string;
  title: string;
  done: boolean;
  position: number;
};

/** Something to buy for an Area to-do (todo_extras migration). */
export type TodoBuy = {
  id: string;
  todo_id: string;
  title: string;
  price: number | null;
  link: string | null;
  bought: boolean;
  position: number;
};

/** A category for projects, like Things' tags (the categories migration). */
export type Category = {
  id: string;
  name: string;
  position: number;
};

/** Which project has which category. */
export type CardCategory = {
  card_id: string;
  category_id: string;
};

/** A link from one Projects card to another; shows on both cards. */
export type CardLink = {
  id: string;
  from_card: string;
  to_card: string;
  reason: CardLinkReason;
};

// A photo on a card itself, or on a step or sub-task (exactly one of the two).
export type Photo = {
  id: string;
  item_id: string | null;
  card_id: string | null;
  /** On an Area to-do (todo_extras migration). */
  todo_id?: string | null;
  path: string;
  created_at: string;
};

export type PhotoOwner = { item_id: string } | { card_id: string } | { todo_id: string };

// A file (PDF, Office, text, image) on a card itself, or on a step or sub-task. Kept in
// the private photos bucket under files/, up to 25 MB (see the card_files_and_drive migration).
export type Attachment = {
  id: string;
  card_id: string | null;
  item_id: string | null;
  /** On an Area to-do (todo_extras migration). */
  todo_id?: string | null;
  path: string;
  name: string;
  size: number;
  mime: string;
  added_by_person: Person | null;
  created_at: string;
};

// ---------- Card history ----------

export type ActivityAction =
  | "created"
  | "renamed"
  | "notes_edited"
  | "status_changed"
  | "due_date_changed"
  | "assignee_changed"
  | "priority_changed"
  | "folder_changed"
  | "obsidian_changed"
  | "drive_changed"
  | "archived"
  | "restored"
  | "step_added"
  | "step_checked"
  | "step_unchecked"
  | "step_renamed"
  | "step_deleted"
  | "photo_added"
  | "photo_removed"
  | "file_added"
  | "file_removed"
  | "shopping_added"
  | "shopping_checked"
  | "shopping_unchecked"
  | "shopping_removed";

// One entry in a card's History section, recorded by a database trigger.
// actor_person resolves the logged-in account that made the change (see the
// card_history migration); it's null for the hourly auto-archive job.
export type CardActivity = {
  id: string;
  card_id: string;
  actor: string | null;
  actor_person: Person | null;
  action: ActivityAction;
  details: Record<string, string | boolean | null | undefined>;
  created_at: string;
  updated_at: string;
};

export const STATUSES: { value: Status; label: string }[] = [
  { value: "someday", label: "Backlog" },
  { value: "todo", label: "Up Next" },
  { value: "doing", label: "Doing" },
  { value: "on_hold", label: "On Hold" },
  { value: "done", label: "Done" },
];

export const ASSIGNEES: { value: Assignee; label: string }[] = [
  { value: P1, label: NAME1 },
  { value: P2, label: NAME2 },
  { value: "both", label: "Both" },
];

/** Highest first. Red is left out because it means overdue. Class names are written out in full so Tailwind finds them. */
export const PRIORITIES: { value: Priority; label: string; dot: string }[] = [
  { value: "high", label: "High", dot: "bg-[var(--cal-orange-fg)]" },
  { value: "medium", label: "Medium", dot: "bg-[var(--cal-blue-fg)]" },
  { value: "low", label: "Low", dot: "bg-[var(--cal-gray-fg)]" },
];

export function priorityInfo(priority: Priority | null) {
  return PRIORITIES.find((p) => p.value === priority);
}

/** 0 for High through 3 for no priority. */
export function priorityRank(c: Pick<Card, "priority">) {
  const i = PRIORITIES.findIndex((p) => p.value === c.priority);
  return i === -1 ? PRIORITIES.length : i;
}

/** For sorting a column: High first and no priority last, then the order cards were dragged into. */
export function byPriorityThenPosition(a: Card, b: Card) {
  return priorityRank(a) - priorityRank(b) || a.position - b.position;
}

export function statusLabel(status: Status) {
  return STATUSES.find((s) => s.value === status)!.label;
}

// ---------- Home Maintenance ----------

export type MaintenanceCategory = "house" | "vehicle" | "pet" | "other";
export type IntervalUnit = "days" | "weeks" | "months" | "years";
export type Parts = "auto_ship" | "order" | "none";

export type MaintenanceItem = {
  id: string;
  title: string;
  category: MaintenanceCategory;
  interval_count: number;
  interval_unit: IntervalUnit;
  last_done: string | null; // "YYYY-MM-DD"
  next_due: string; // "YYYY-MM-DD"
  parts: Parts;
  link: string;
  notes: string;
  vehicle_ids: string[]; // which vehicles, for Vehicle items (can be more than one)
  pet_ids: string[]; // which pets, for Pet items (can be more than one)
  last_done_by: string | null; // user id of whoever did the latest check-off (not a history)
  /** The Home Info card it's about (the furnace filter -> the furnace); undefined until the home_info migration. */
  home_info_id?: string | null;
};

/** One line on a Home Info card, like Model or Filter size. */
export type HomeInfoField = { label: string; value: string };

/** What we know about a thing in the house or garage (the home_info table). */
export type HomeInfo = {
  id: string;
  name: string;
  category: MaintenanceCategory;
  fields: HomeInfoField[];
  notes: string;
  photo_path: string | null;
  position: number;
  created_at: string;
};

/** A Home Info card linked to a project (card_home_info). */
export type CardHomeInfo = { card_id: string; home_info_id: string };

export type Vehicle = {
  id: string;
  name: string;
  position: number;
};

export type Pet = {
  id: string;
  name: string;
  position: number;
};

export const CATEGORIES: { value: MaintenanceCategory; label: string }[] = [
  { value: "house", label: "House" },
  { value: "vehicle", label: "Vehicle" },
  { value: "pet", label: "Pet" },
  { value: "other", label: "Other" },
];

export const UNITS: { value: IntervalUnit; label: string }[] = [
  { value: "days", label: "Days" },
  { value: "weeks", label: "Weeks" },
  { value: "months", label: "Months" },
  { value: "years", label: "Years" },
];

/** "Every 6 months", "Every month" */
export function everyLabel(count: number, unit: IntervalUnit) {
  const singular = unit.slice(0, -1);
  return count === 1 ? `Every ${singular}` : `Every ${count} ${unit}`;
}

// ---------- Calendar ----------

export type Person = "one" | "two";

export type CalendarColor = "blue" | "pink" | "purple" | "teal" | "green" | "orange" | "brown" | "gray";

/** The colors a linked calendar can be. Class names are written out in full so Tailwind finds them. */
export const CALENDAR_COLORS: { value: CalendarColor; label: string; dot: string; chip: string }[] = [
  { value: "blue", label: "Blue", dot: "bg-[var(--cal-blue-fg)]", chip: "bg-[var(--cal-blue-bg)] text-[var(--cal-blue-fg)]" },
  { value: "pink", label: "Pink", dot: "bg-[var(--cal-pink-fg)]", chip: "bg-[var(--cal-pink-bg)] text-[var(--cal-pink-fg)]" },
  { value: "purple", label: "Purple", dot: "bg-[var(--cal-purple-fg)]", chip: "bg-[var(--cal-purple-bg)] text-[var(--cal-purple-fg)]" },
  { value: "teal", label: "Teal", dot: "bg-[var(--cal-teal-fg)]", chip: "bg-[var(--cal-teal-bg)] text-[var(--cal-teal-fg)]" },
  { value: "green", label: "Green", dot: "bg-[var(--cal-green-fg)]", chip: "bg-[var(--cal-green-bg)] text-[var(--cal-green-fg)]" },
  { value: "orange", label: "Orange", dot: "bg-[var(--cal-orange-fg)]", chip: "bg-[var(--cal-orange-bg)] text-[var(--cal-orange-fg)]" },
  { value: "brown", label: "Brown", dot: "bg-[var(--cal-brown-fg)]", chip: "bg-[var(--cal-brown-bg)] text-[var(--cal-brown-fg)]" },
  { value: "gray", label: "Gray", dot: "bg-[var(--cal-gray-fg)]", chip: "bg-[var(--cal-gray-bg)] text-[var(--cal-gray-fg)]" },
];

export function calendarColor(color: CalendarColor) {
  return CALENDAR_COLORS.find((c) => c.value === color) ?? CALENDAR_COLORS[0];
}

export type LinkedCalendar = {
  id: string;
  name: string;
  owner: Person;
  url: string | null; // null for calendars from a connected Google account
  color: CalendarColor;
  enabled: boolean;
  google_calendar_id: string | null;
  google_can_edit: boolean;
};

export const personName = (p: Person) => (p === P1 ? NAME1 : NAME2);

/** "Google", "iCloud", "Outlook" from a calendar link. */
export function calendarSource(cal: Pick<LinkedCalendar, "url" | "google_calendar_id">) {
  if (cal.google_calendar_id || !cal.url) return "Google";
  const url = cal.url;
  const host = url.replace(/^\w+:\/\//, "").split("/")[0].toLowerCase();
  if (host.includes("google")) return "Google";
  if (host.includes("icloud") || host.includes("apple")) return "iCloud";
  if (host.includes("outlook") || host.includes("office") || host.includes("live.com"))
    return "Outlook";
  return "Calendar";
}

/** A connected Google account (the keys stay on the server). */
export type GoogleConnection = { owner: Person; email: string };

/**
 * An event's time, the same way for Tagged, Google and linked calendars.
 * All-day: "YYYY-MM-DD" dates. Timed: ISO timestamps. The end is exclusive.
 */
export type EventTime = { allDay: boolean; start: string; end: string };

/** What can be edited on an event. */
export type EventFields = EventTime & { title: string; location: string; notes: string };

/** A Tagged event, as stored. */
export type TaggedEvent = {
  id: string;
  title: string;
  all_day: boolean;
  start_date: string | null;
  end_date: string | null;
  starts_at: string | null;
  ends_at: string | null;
  location: string;
  notes: string;
};

export function taggedEventTime(e: TaggedEvent): EventTime {
  return e.all_day
    ? { allDay: true, start: e.start_date!, end: e.end_date! }
    : { allDay: false, start: e.starts_at!, end: e.ends_at! };
}

export function taggedEventRow(f: EventFields): Omit<TaggedEvent, "id"> {
  return {
    title: f.title.trim(),
    all_day: f.allDay,
    start_date: f.allDay ? f.start : null,
    end_date: f.allDay ? f.end : null,
    starts_at: f.allDay ? null : f.start,
    ends_at: f.allDay ? null : f.end,
    location: f.location.trim(),
    notes: f.notes.trim(),
  };
}

// ---------- Settings ----------

/** Shared by both of you (app_settings). */
export type Settings = {
  auto_archive_days: number; // Done cards are archived after this many days
  /** The in-app Calendar tab; off (the default) hides it for both of you. Undefined until the
   *  show_calendar migration, which also means off. */
  show_calendar?: boolean;
};

/** Each person's own look (user_settings), saved to their account. */
export type UserSettings = {
  user_id: string;
  /** The button color and glow each person saved before the shared theme (2026-11-12). Kept in
   * the table untouched; the accent comes from the look now, so the app no longer uses them. */
  accent: string;
  glow?: string;
  projects_background: string | null; // see BoardBackground
  maintenance_background: string | null;
  calendar_background: string | null;
  work_background: string | null; // the owner's private Work board
  /** The theme picked in Settings → Theme (src/lib/scenes.ts), or null. */
  look_theme?: string | null;
  /** Blur your own photo backgrounds. */
  photo_blur?: boolean;
  /** Your own menu order and hidden items (Edit menu). Missing until the boards migration is applied. */
  menu_layout?: MenuLayout | null;
  /** The daily "due today" alert and its hour (Mountain time). Missing until the
   * reminders_and_notifications migration is applied. */
  notify_enabled?: boolean;
  notify_hour?: number;
};

/** The menu items are named "projects", "maintenance", "calendar", "work" and "board:<id>". */
/** `pinned`: your boards kept on the phone's bottom bar (Edit menu's pin), even when hidden in the menu. */
export type MenuLayout = { order: string[]; hidden: string[]; pinned?: string[] };

// ---------- Board backgrounds (personal) ----------

export type Board = "projects" | "maintenance" | "calendar" | "work";
export const BOARDS: Board[] = ["projects", "maintenance", "calendar", "work"];

/** Empty for the plain background, "color:<name>", "gradient:<name>", or "photo:<storage path>". */
export type BoardBackground = string | null;

// Deep enough that white headings stay readable on them. Red is left out because it means overdue.
export const BACKGROUND_COLORS = [
  { value: "blue", label: "Blue", color: "#2c5f8f" },
  { value: "sky", label: "Sky", color: "#2f7fa6" },
  { value: "teal", label: "Teal", color: "#1f6f6a" },
  { value: "green", label: "Green", color: "#2e6b4f" },
  { value: "olive", label: "Olive", color: "#5f6b2e" },
  { value: "orange", label: "Orange", color: "#b24f12" },
  { value: "pink", label: "Pink", color: "#a23b6c" },
  { value: "purple", label: "Purple", color: "#6d44b8" },
  { value: "brown", label: "Brown", color: "#7a5536" },
  { value: "slate", label: "Slate", color: "#3d4a57" },
] as const;

export function backgroundColor(bg: BoardBackground) {
  const name = bg?.startsWith("color:") ? bg.slice(6) : null;
  return BACKGROUND_COLORS.find((c) => c.value === name)?.color ?? null;
}

// Built from the colors above, so white headings stay readable. No red.
export const BACKGROUND_GRADIENTS = [
  { value: "ocean", label: "Ocean", from: "#1f3b73", to: "#2f7fa6" },
  { value: "lagoon", label: "Lagoon", from: "#1f6f6a", to: "#2c5f8f" },
  { value: "forest", label: "Forest", from: "#1f4d3a", to: "#5f6b2e" },
  { value: "aurora", label: "Aurora", from: "#1f6f6a", to: "#6d44b8" },
  { value: "dusk", label: "Dusk", from: "#6d44b8", to: "#2c5f8f" },
  { value: "berry", label: "Berry", from: "#a23b6c", to: "#6d44b8" },
  { value: "sunset", label: "Sunset", from: "#b24f12", to: "#a23b6c" },
  { value: "night", label: "Night", from: "#1b2330", to: "#3d4a57" },
] as const;

/** The CSS gradient for a "gradient:<name>" background, or null. */
export function backgroundGradient(bg: BoardBackground) {
  const name = bg?.startsWith("gradient:") ? bg.slice(9) : null;
  const g = BACKGROUND_GRADIENTS.find((x) => x.value === name);
  if (g) return `linear-gradient(135deg, ${g.from}, ${g.to})`;
  // Blurred landscapes are stored as "gradient:<scene>" too (src/lib/scenes.ts).
  return name ? sceneBackground(name) : null;
}

/** "Blue", "Sunset", "Photo", or "None". */
export function backgroundLabel(bg: BoardBackground) {
  if (!bg) return "None";
  if (backgroundPhoto(bg)) return "Photo";
  const name = bg.slice(bg.indexOf(":") + 1);
  return [...BACKGROUND_COLORS, ...BACKGROUND_GRADIENTS, ...BACKGROUND_SCENES].find((c) => c.value === name)?.label ?? "None";
}

export function backgroundPhoto(bg: BoardBackground) {
  return bg?.startsWith("photo:") ? bg.slice(6) : null;
}

export const ARCHIVE_PRESETS = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 182, label: "6 months" },
  { days: 365, label: "1 year" },
];

/** "7 days", "6 months", "1 day" */
export function archiveAfterLabel(days: number) {
  return ARCHIVE_PRESETS.find((p) => p.days === days)?.label ?? `${days} day${days === 1 ? "" : "s"}`;
}

// ---------- Chores (inside Maintenance) ----------

export type Chore = {
  id: string;
  title: string;
  assignee: Assignee;
  /** 0 = Monday ... 6 = Sunday */
  weekdays: number[];
  notes: string;
  position: number;
};

export type ChoreCheck = {
  id: string;
  chore_id: string;
  /** "YYYY-MM-DD" */
  done_on: string;
  done_by: string | null;
};
