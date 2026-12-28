"use client";

import { keepUnchanged } from "@/lib/keep-unchanged";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { addDays, addInterval, daysFromToday, fromISO, todayISO } from "@/lib/dates";
import { useIsOwner } from "@/lib/use-is-owner";
import { useMode } from "@/lib/mode";
import { priorityRank, type Priority } from "@/lib/types";

// The Work board: the owner's private board for his work. Its data lives
// in the work_ tables (see the work_board migration), which only the owner's login can read
// or write. It has its own small store, separate from the shared one in store.tsx, that
// is only loaded (and only listens for live changes) for the owner's login, and only once he
// opens a page that needs it. the other person's login never loads it or subscribes.

export type WorkStatus = "backlog" | "todo" | "doing" | "waiting" | "done";

/** `emoji` is the Area's icon (work_area_emoji migration); until that runs it is missing and the color dot shows. */
export type WorkArea = { id: string; name: string; color: string; emoji?: string | null; position: number };
export type WorkPerson = {
  id: string;
  name: string;
  initials: string;
  color: string;
  is_lead: boolean;
  position: number;
};

export type WorkCard = {
  id: string;
  title: string;
  notes: string;
  status: WorkStatus;
  due_date: string | null; // "YYYY-MM-DD"
  priority: Priority | null;
  area_id: string | null;
  /** With no Area: the Area it sits right after in the one list (null: at the top). The home_after migration. */
  home_after?: string | null;
  /** A day to work on it, apart from its due date (the work_inbox_when_todos migration). */
  when_on?: string | null;
  /** When to send a reminder (the work_reminders migration). */
  remind_at?: string | null;
  /** The date window's extras, like Projects' (the work_matrix_and_dates migration). */
  due_time?: string | null;
  start_date?: string | null;
  start_time?: string | null;
  remind_constant?: boolean;
  repeat_count?: number | null;
  repeat_unit?: "days" | "weeks" | "months" | "years" | null;
  repeat_weekdays?: boolean;
  owner_id: string | null;
  position: number;
  completed_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

/** A to-do that belongs to a Work Area, not a card (the work_inbox_when_todos migration). */
export type WorkTodo = {
  id: string;
  area_id: string;
  title: string;
  notes: string;
  done: boolean;
  completed_at: string | null;
  when_on: string | null;
  /** When to send a reminder (the work_reminders migration). */
  remind_at?: string | null;
  position: number;
  created_at: string;
};

/** Something captured for Work, waiting to be filed into a card or tossed. */
export type WorkInboxItem = { id: string; title: string; note: string; link: string | null; created_at: string };

// A step on a card (parent_id null) or a sub-task of a step.
export type WorkItem = {
  id: string;
  card_id: string;
  parent_id: string | null;
  title: string;
  done: boolean;
  position: number;
};

export type WorkLink = {
  id: string;
  card_id: string;
  name: string;
  url: string;
  position: number;
};

export type WorkActivity = {
  id: string;
  card_id: string;
  action: string;
  details: Record<string, string | null | undefined>;
  created_at: string;
  updated_at: string;
};

export const WORK_COLUMNS: { value: WorkStatus; label: string; emptyBody: string }[] = [
  { value: "backlog", label: "Backlog", emptyBody: "Cards with no date yet wait here." },
  { value: "todo", label: "Up Next", emptyBody: "Cards land here once they have a due date." },
  { value: "doing", label: "Doing", emptyBody: "What you're working on now." },
  { value: "waiting", label: "Waiting", emptyBody: "Waiting on someone else." },
  { value: "done", label: "Done", emptyBody: "Finished cards, until they're archived." },
];
export const workStatusLabel = (s: WorkStatus) => WORK_COLUMNS.find((c) => c.value === s)?.label ?? s;

/** Colors an Area or an owner can have. They use the --dev-* light/dark shades in globals.css. */
export const WORK_COLORS = ["blue", "amber", "pink", "teal", "green", "purple", "gray"] as const;
export const workColor = (color: string) => `var(--work-${color}, var(--work-gray))`;

/** "Me" → "ME", "Lead 3" → "L3", "Warehouse" → "WH". */
export function workInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return words.slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  return (words[0] ?? "?").slice(0, 2).toUpperCase();
}

/** The link tile's label, from where the link lives. */
export function linkKind(url: string): { tag: "DOC" | "XLS" | "TMS" | "LINK"; where: string } {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    // Not a link we can read; shown as a plain link below.
  }
  const lower = url.toLowerCase();
  if (host.includes("teams.microsoft.com") || host.includes("teams.live.com")) return { tag: "TMS", where: "Microsoft Teams" };
  if (/\.xlsx?(\?|$)/.test(lower) || lower.includes(":x:") || host.includes("sheets.google")) return { tag: "XLS", where: host };
  if (/\.docx?(\?|$)/.test(lower) || lower.includes(":w:") || host.includes("docs.google")) return { tag: "DOC", where: host };
  return { tag: "LINK", where: host || "link" };
}

export const isHttpsUrl = (url: string) => /^https:\/\/[^\s]+$/i.test(url.trim());

export const byWorkPriorityThenPosition = (a: WorkCard, b: WorkCard) =>
  priorityRank(a) - priorityRank(b) || a.position - b.position;

export const stepsOf = (items: WorkItem[], cardId: string) => items.filter((i) => i.card_id === cardId && !i.parent_id);
export const subtasksOf = (items: WorkItem[], stepId: string) => items.filter((i) => i.parent_id === stepId);

/** Late: past its due date and not done. */
export const isLate = (c: WorkCard) => c.status !== "done" && !!c.due_date && daysFromToday(c.due_date) < 0;

// ---------- store ----------

type Data = {
  areas: WorkArea[];
  people: WorkPerson[];
  cards: WorkCard[];
  items: WorkItem[];
  links: WorkLink[];
  todos: WorkTodo[];
  inbox: WorkInboxItem[];
  /** True once the work_inbox_when_todos migration is applied (When days, to-dos, Inbox). */
  extrasReady: boolean;
};
const EMPTY: Data = { areas: [], people: [], cards: [], items: [], links: [], todos: [], inbox: [], extrasReady: false };

type WorkStore = Data & {
  /** True once it's loading for the owner (false for the other person, and before a Work page is opened). */
  enabled: boolean;
  loading: boolean;
  actions: ReturnType<typeof makeActions>;
};
const WorkContext = createContext<WorkStore | null>(null);

const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;
const WORK_TABLES = ["work_areas", "work_people", "work_cards", "work_checklist_items", "work_links"] as const;

// Pages that read Work data. The store stays asleep until one of them opens.
const needsWork = (pathname: string) =>
  pathname === "/work" || pathname.startsWith("/work/") || pathname === "/settings" || pathname === "/archive";

export function WorkBoardProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isOwner = useIsOwner();
  const [woken, setWoken] = useState(false);
  const enabled = isOwner === true && woken;
  // Work mode shows Work's lists and Areas in the menu on every page, so it wakes the store too.
  const { mode } = useMode();
  const wantsWork = isOwner === true && (needsWork(pathname) || mode === "work");
  if (wantsWork && !woken) setWoken(true);

  const [data, setData] = useState<Data>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [engine] = useState(() => createEngine(setData, () => setLoading(false)));

  useEffect(() => {
    if (!enabled) return;
    const { supabase, reload } = engine;
    const first = setTimeout(reload, 0);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reloadSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(reload, 250);
    };
    let channel = supabase.channel("work-board");
    for (const table of WORK_TABLES) {
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, reloadSoon);
    }
    channel.subscribe();
    // The Part 2 tables get their own channel, so a missing table can't upset the one above.
    let extras = supabase.channel("work-extras");
    for (const table of ["work_todos", "work_inbox"]) {
      extras = extras.on("postgres_changes", { event: "*", schema: "public", table }, reloadSoon);
    }
    extras.subscribe();
    const onVisible = () => {
      if (document.visibilityState === "visible") reloadSoon();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
      supabase.removeChannel(extras);
    };
  }, [engine, enabled]);

  const value = useMemo(
    () => ({ ...data, enabled, loading, actions: engine.actions }),
    [data, enabled, loading, engine],
  );
  return <WorkContext.Provider value={value}>{children}</WorkContext.Provider>;
}

export function useWorkBoard() {
  const store = useContext(WorkContext);
  if (!store) throw new Error("useWorkBoard must be used inside WorkBoardProvider");
  return store;
}

type SetData = (change: (d: Data) => Data) => void;

function createEngine(publish: (d: Data) => void, onLoaded: () => void) {
  const supabase = createClient();
  let current = EMPTY;
  const setData: SetData = (change) => {
    const next = change(current);
    if (next === current) return;
    current = next;
    publish(current);
  };

  async function reload() {
    const [areas, people, cards, items, links] = await Promise.all([
      supabase.from("work_areas").select("*"),
      supabase.from("work_people").select("*"),
      supabase.from("work_cards").select("*"),
      supabase.from("work_checklist_items").select("*"),
      supabase.from("work_links").select("*"),
    ]);
    const error = areas.error || people.error || cards.error || items.error || links.error;
    if (error) {
      console.error(error);
      onLoaded();
      return;
    }
    // The Part 2 tables load on their own: until their migration is applied they're just empty.
    const [todos, inbox] = await Promise.all([
      supabase.from("work_todos").select("*"),
      supabase.from("work_inbox").select("*"),
    ]);
    const extrasReady = !todos.error && !inbox.error;
    setData((prev) => keepUnchanged(prev, {
      areas: (areas.data as WorkArea[]).sort(byPosition),
      people: (people.data as WorkPerson[]).sort(byPosition),
      cards: (cards.data as WorkCard[]).sort(byPosition),
      items: (items.data as WorkItem[]).sort(byPosition),
      links: (links.data as WorkLink[]).sort(byPosition),
      todos: extrasReady ? (todos.data as WorkTodo[]).sort(byPosition) : [],
      inbox: extrasReady ? (inbox.data as WorkInboxItem[]).sort((a, b) => b.created_at.localeCompare(a.created_at)) : [],
      extrasReady,
    }));
    onLoaded();
  }

  return { supabase, reload, actions: makeActions(supabase, setData, () => current, reload) };
}

export type NewWorkCard = {
  title: string;
  status?: WorkStatus;
  area_id?: string | null;
  owner_id?: string | null;
  notes?: string;
  due_date?: string | null;
  priority?: Priority | null;
};

function makeActions(
  supabase: ReturnType<typeof createClient>,
  setData: SetData,
  get: () => Data,
  reload: () => Promise<void>,
) {
  // Change the screen right away, save in the background, and reload if it fails.
  async function save(local: (d: Data) => Data, remote: () => PromiseLike<{ error: unknown }>) {
    setData(local);
    const { error } = await remote();
    if (error) {
      console.error(error);
      alert("That change didn't save. Check your connection and try again.");
      await reload();
    }
  }

  const nextPosition = (list: { position: number }[]) =>
    list.length ? Math.max(...list.map((x) => x.position)) + 1 : 1;

  /** A position that puts something just above `beforeId` in `sorted` (or at the end). */
  function positionBefore(sorted: { id: string; position: number }[], beforeId: string | null) {
    const index = beforeId ? sorted.findIndex((x) => x.id === beforeId) : -1;
    if (index === -1) return nextPosition(sorted);
    const after = sorted[index].position;
    const before = index > 0 ? sorted[index - 1].position : after - 1;
    return (before + after) / 2;
  }

  function patchCard(id: string, patch: Partial<WorkCard>) {
    save(
      (d) => ({ ...d, cards: d.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)).sort(byPosition) }),
      () => supabase.from("work_cards").update(patch).eq("id", id),
    );
  }

  const actions = {
    /** Adds a card at the bottom of its priority group. New cards start as Medium. */
    createCard(fields: NewWorkCard) {
      // A card with a due date doesn't wait in Backlog (same rule as Projects).
      const status = fields.status ?? (fields.due_date ? "todo" : "backlog");
      const row = {
        id: crypto.randomUUID(),
        title: fields.title.trim(),
        notes: fields.notes ?? "",
        status,
        due_date: fields.due_date ?? null,
        priority: fields.priority === undefined ? ("medium" as Priority) : fields.priority,
        area_id: fields.area_id ?? null,
        owner_id: fields.owner_id ?? null,
        position: nextPosition(get().cards.filter((c) => c.status === status && !c.archived_at)),
      };
      const now = new Date().toISOString();
      const card: WorkCard = {
        ...row,
        completed_at: status === "done" ? now : null,
        archived_at: null,
        created_at: now,
        updated_at: now,
      };
      save(
        (d) => ({ ...d, cards: [...d.cards, card] }),
        () => supabase.from("work_cards").insert(row),
      );
      return card.id;
    },

    updateCard(
      id: string,
      patch: Partial<Pick<WorkCard, "title" | "notes" | "due_date" | "priority" | "area_id" | "owner_id" | "repeat_count" | "repeat_unit">>,
    ) {
      const card = get().cards.find((c) => c.id === id);
      const change: Partial<WorkCard> = { ...patch };
      // A Backlog card that gets a due date moves to the end of Up Next.
      if (card?.status === "backlog" && patch.due_date) {
        change.status = "todo";
        change.position = nextPosition(get().cards.filter((c) => c.status === "todo" && !c.archived_at));
      }
      patchCard(id, change);
    },

    /** The date window (the same as Projects'): the day and repeat first, then the time,
     *  Duration, Constant reminder and Every weekday (a second save, so the day still saves
     *  before the work_matrix_and_dates migration), and the reminder. */
    setDate(
      id: string,
      f: {
        base: Pick<WorkCard, "due_date" | "repeat_count" | "repeat_unit">;
        extra: Pick<WorkCard, "due_time" | "start_date" | "start_time" | "remind_constant" | "repeat_weekdays">;
        remindAt: string | null;
      },
    ) {
      actions.updateCard(id, f.base);
      patchCard(id, f.extra);
      actions.setReminder("work_cards", id, f.remindAt);
    },

    /** Moves a card to a column, just above another card with the same priority (or to the end of its group). */
    moveCard(id: string, status: WorkStatus, beforeId: string | null = null) {
      const card = get().cards.find((c) => c.id === id);
      if (!card) return;
      const rank = priorityRank(card);
      const group = get()
        .cards.filter((c) => c.status === status && !c.archived_at && c.id !== id && priorityRank(c) === rank)
        .sort(byPosition);
      const position = positionBefore(group, beforeId);
      const completed_at = status !== "done" ? null : card.status === "done" ? card.completed_at : new Date().toISOString();
      patchCard(id, { status, position, completed_at });
      // A repeating card that just got done makes its next one, like Projects'.
      if (status === "done" && card.status !== "done" && card.repeat_count && card.repeat_unit) actions.repeatCard(card);
    },

    /** The next copy of a repeating card: due one interval later (or the next weekday), steps unchecked, in Up Next. */
    repeatCard(card: WorkCard) {
      let due = addInterval(card.due_date ?? todayISO(), card.repeat_count!, card.repeat_unit!);
      if (card.repeat_weekdays) {
        due = addDays(card.due_date ?? todayISO(), 1);
        while ([0, 6].includes(fromISO(due).getDay())) due = addDays(due, 1);
      }
      const now = new Date().toISOString();
      const copy: WorkCard = {
        ...card,
        id: crypto.randomUUID(),
        status: "todo",
        due_date: due,
        when_on: null,
        remind_at: null,
        completed_at: null,
        archived_at: null,
        created_at: now,
        updated_at: now,
        position: nextPosition(get().cards.filter((c) => c.status === "todo" && !c.archived_at)),
      };
      const steps = get().items.filter((i) => i.card_id === card.id && !i.parent_id);
      const newItems: WorkItem[] = steps.map((i) => ({ id: crypto.randomUUID(), card_id: copy.id, parent_id: null, title: i.title, done: false, position: i.position }));
      save(
        (d) => ({ ...d, cards: [...d.cards, copy], items: [...d.items, ...newItems] }),
        async () => {
          const res = await supabase.from("work_cards").insert({
            id: copy.id,
            title: copy.title,
            notes: copy.notes,
            status: copy.status,
            due_date: copy.due_date,
            priority: copy.priority,
            area_id: copy.area_id,
            owner_id: copy.owner_id,
            position: copy.position,
            repeat_count: copy.repeat_count,
            repeat_unit: copy.repeat_unit,
            ...(copy.repeat_weekdays ? { repeat_weekdays: true } : {}),
            ...(copy.due_time ? { due_time: copy.due_time } : {}),
            ...(copy.remind_constant ? { remind_constant: true } : {}),
          });
          if (res.error || !newItems.length) return res;
          return supabase.from("work_checklist_items").insert(newItems);
        },
      );
    },

    /** Puts a card just above another one in a list of cards (null: at its end), and into
     *  another Area when `areaId` is given (the menu's and Work Home's one list, like Projects). */
    placeCard(id: string, beforeId: string | null, list: WorkCard[], patch: Partial<Pick<WorkCard, "area_id" | "home_after">> = {}) {
      const others = list.filter((c) => c.id !== id);
      const index = beforeId ? others.findIndex((c) => c.id === beforeId) : -1;
      const at = index === -1 ? others.length : index;
      const prev = others[at - 1]?.position;
      const next = others[at]?.position;
      let moves: { id: string; position: number }[];
      if (prev === undefined || next === undefined || prev < next) {
        // Room between the neighbours: only this card moves.
        const position = prev === undefined ? (next ?? 1) - 1 : next === undefined ? prev + 1 : (prev + next) / 2;
        moves = [{ id, position }];
      } else {
        // Positions are counted per column, so a mixed list can tie: renumber it in the new order.
        const order = [...others.slice(0, at).map((c) => c.id), id, ...others.slice(at).map((c) => c.id)];
        const base = Math.min(...list.map((c) => c.position));
        moves = order
          .map((cid, i) => ({ id: cid, position: base + i }))
          .filter((m) => list.find((c) => c.id === m.id)?.position !== m.position || m.id === id);
      }
      const byId = new Map(moves.map((m) => [m.id, m.position]));
      const area = patch;
      save(
        (d) => ({
          ...d,
          cards: d.cards.map((c) => (byId.has(c.id) ? { ...c, position: byId.get(c.id)!, ...(c.id === id ? area : {}) } : c)),
        }),
        () =>
          Promise.all(
            moves.map((m) =>
              supabase
                .from("work_cards")
                .update({ position: m.position, ...(m.id === id ? area : {}) })
                .eq("id", m.id),
            ),
          ).then((results) => results.find((r) => r.error) ?? results[0]),
      );
    },

    /** Sets a card's When day (null clears it). A Backlog card that gets a day moves to Up Next. */
    setWhen(id: string, day: string | null) {
      const card = get().cards.find((c) => c.id === id);
      if (!card) return;
      const change: Partial<WorkCard> = { when_on: day };
      if (day && card.status === "backlog") {
        change.status = "todo";
        change.position = nextPosition(get().cards.filter((c) => c.status === "todo" && !c.archived_at));
      }
      patchCard(id, change);
    },

    /** Sets (or clears) a reminder on a Work card or Area to-do; a new time sends again. */
    setReminder(table: "work_cards" | "work_todos", id: string, at: string | null) {
      const change = { remind_at: at, reminded_at: null };
      save(
        (d) =>
          table === "work_cards"
            ? { ...d, cards: d.cards.map((c) => (c.id === id ? { ...c, remind_at: at } : c)) }
            : { ...d, todos: d.todos.map((t) => (t.id === id ? { ...t, remind_at: at } : t)) },
        () => supabase.from(table).update(change).eq("id", id),
      );
    },

    /** Someday: back to Backlog with no When day. */
    whenSomeday(id: string) {
      const card = get().cards.find((c) => c.id === id);
      if (!card) return;
      patchCard(id, {
        when_on: null,
        status: "backlog",
        position: card.status === "backlog" ? card.position : nextPosition(get().cards.filter((c) => c.status === "backlog" && !c.archived_at)),
      });
    },

    /** Undo for When: puts back the card's old day, column and spot exactly. */
    restoreWhen(id: string, was: Pick<WorkCard, "status" | "position"> & { when_on: string | null }) {
      patchCard(id, was);
    },

    createTodo(areaId: string, title: string, fields: { notes?: string; when_on?: string | null } = {}) {
      const todo: WorkTodo = {
        id: crypto.randomUUID(),
        area_id: areaId,
        title: title.trim(),
        notes: fields.notes ?? "",
        done: false,
        completed_at: null,
        when_on: fields.when_on ?? null,
        position: nextPosition(get().todos.filter((t) => t.area_id === areaId)),
        created_at: new Date().toISOString(),
      };
      const { created_at: _created, ...row } = todo;
      void _created;
      save(
        (d) => ({ ...d, todos: [...d.todos, todo] }),
        () => supabase.from("work_todos").insert(row),
      );
      return todo.id;
    },

    updateTodo(id: string, patch: Partial<Pick<WorkTodo, "title" | "notes" | "done" | "when_on" | "area_id">>) {
      const change: Partial<WorkTodo> = { ...patch };
      if (patch.done !== undefined) change.completed_at = patch.done ? new Date().toISOString() : null;
      save(
        (d) => ({ ...d, todos: d.todos.map((t) => (t.id === id ? { ...t, ...change } : t)) }),
        () => supabase.from("work_todos").update(change).eq("id", id),
      );
    },

    /** Undo for Delete: puts the same to-do back, in its old spot. */
    restoreTodo(todo: WorkTodo) {
      save(
        (d) => ({ ...d, todos: [...d.todos.filter((t) => t.id !== todo.id), todo].sort(byPosition) }),
        () => supabase.from("work_todos").insert(todo),
      );
    },

    deleteTodo(id: string) {
      save(
        (d) => ({ ...d, todos: d.todos.filter((t) => t.id !== id) }),
        () => supabase.from("work_todos").delete().eq("id", id),
      );
    },

    /** Adds something to the Work Inbox (or puts a tossed one back, for Undo). */
    addInbox(fields: { title: string; note?: string; link?: string | null }, restore?: WorkInboxItem) {
      const item: WorkInboxItem = restore ?? {
        id: crypto.randomUUID(),
        title: fields.title.trim(),
        note: fields.note ?? "",
        link: fields.link || null,
        created_at: new Date().toISOString(),
      };
      save(
        (d) => ({ ...d, inbox: [item, ...d.inbox.filter((i) => i.id !== item.id)].sort((a, b) => b.created_at.localeCompare(a.created_at)) }),
        () => supabase.from("work_inbox").insert(item),
      );
      return item;
    },

    /** Edits a Work Inbox item's note (the computer Inbox's NOTE box). */
    updateInbox(id: string, patch: Partial<Pick<WorkInboxItem, "note">>) {
      save(
        (d) => ({ ...d, inbox: d.inbox.map((i) => (i.id === id ? { ...i, ...patch } : i)) }),
        () => supabase.from("work_inbox").update(patch).eq("id", id),
      );
    },

    removeInbox(id: string) {
      save(
        (d) => ({ ...d, inbox: d.inbox.filter((i) => i.id !== id) }),
        () => supabase.from("work_inbox").delete().eq("id", id),
      );
    },

    archiveCard(id: string) {
      patchCard(id, { archived_at: new Date().toISOString() });
    },

    /** Archives several cards at once (the Done column's Archive all). */
    archiveCards(ids: string[]) {
      if (!ids.length) return;
      const archived_at = new Date().toISOString();
      const set = new Set(ids);
      save(
        (d) => ({ ...d, cards: d.cards.map((c) => (set.has(c.id) ? { ...c, archived_at } : c)) }),
        () => supabase.from("work_cards").update({ archived_at }).in("id", ids),
      );
    },

    /** Undo for Archive all: puts the cards back exactly as they were (Done clock untouched). */
    unarchiveCards(ids: string[]) {
      if (!ids.length) return;
      const set = new Set(ids);
      save(
        (d) => ({ ...d, cards: d.cards.map((c) => (set.has(c.id) ? { ...c, archived_at: null } : c)) }),
        () => supabase.from("work_cards").update({ archived_at: null }).in("id", ids),
      );
    },

    restoreCard(id: string) {
      const card = get().cards.find((c) => c.id === id);
      patchCard(id, { archived_at: null, completed_at: card?.status === "done" ? new Date().toISOString() : null });
    },

    deleteCard(id: string) {
      save(
        (d) => ({
          ...d,
          cards: d.cards.filter((c) => c.id !== id),
          items: d.items.filter((i) => i.card_id !== id),
          links: d.links.filter((l) => l.card_id !== id),
        }),
        () => supabase.from("work_cards").delete().eq("id", id),
      );
    },

    // ---------- checklist ----------

    addItem(cardId: string, title: string, parentId: string | null = null) {
      if (!title.trim()) return;
      const item: WorkItem = {
        id: crypto.randomUUID(),
        card_id: cardId,
        parent_id: parentId,
        title: title.trim(),
        done: false,
        position: nextPosition(get().items.filter((i) => i.card_id === cardId && i.parent_id === parentId)),
      };
      save(
        (d) => ({ ...d, items: [...d.items, item] }),
        () => supabase.from("work_checklist_items").insert(item),
      );
      return item.id;
    },

    toggleItem(id: string) {
      const item = get().items.find((i) => i.id === id);
      if (!item) return;
      const done = !item.done;
      save(
        (d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, done } : i)) }),
        () => supabase.from("work_checklist_items").update({ done }).eq("id", id),
      );
    },

    renameItem(id: string, title: string) {
      if (!title.trim()) return;
      save(
        (d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, title: title.trim() } : i)) }),
        () => supabase.from("work_checklist_items").update({ title: title.trim() }).eq("id", id),
      );
    },

    deleteItem(id: string) {
      save(
        (d) => ({ ...d, items: d.items.filter((i) => i.id !== id && i.parent_id !== id) }),
        () => supabase.from("work_checklist_items").delete().eq("id", id),
      );
    },

    /** Drag a step or sub-task up or down: just above another one, or to the end. */
    moveItem(id: string, beforeId: string | null) {
      const item = get().items.find((i) => i.id === id);
      if (!item) return;
      const siblings = get()
        .items.filter((i) => i.card_id === item.card_id && i.parent_id === item.parent_id && i.id !== id)
        .sort(byPosition);
      const position = positionBefore(siblings, beforeId);
      save(
        (d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, position } : i)).sort(byPosition) }),
        () => supabase.from("work_checklist_items").update({ position }).eq("id", id),
      );
    },

    // ---------- links ----------

    addLink(cardId: string, name: string, url: string) {
      const link: WorkLink = {
        id: crypto.randomUUID(),
        card_id: cardId,
        name: name.trim(),
        url: url.trim(),
        position: nextPosition(get().links.filter((l) => l.card_id === cardId)),
      };
      save(
        (d) => ({ ...d, links: [...d.links, link] }),
        () => supabase.from("work_links").insert(link),
      );
      return link.id;
    },

    deleteLink(id: string) {
      save(
        (d) => ({ ...d, links: d.links.filter((l) => l.id !== id) }),
        () => supabase.from("work_links").delete().eq("id", id),
      );
    },

    // ---------- Areas and owners (Settings) ----------

    createArea(name: string): string | null {
      if (!name.trim()) return null;
      const row = { id: crypto.randomUUID(), name: name.trim(), color: "blue", position: nextPosition(get().areas) };
      save(
        (d) => ({ ...d, areas: [...d.areas, row] }),
        () => supabase.from("work_areas").insert(row),
      );
      return row.id;
    },

    updateArea(id: string, patch: Partial<Pick<WorkArea, "name" | "color" | "emoji">>) {
      save(
        (d) => ({ ...d, areas: d.areas.map((a) => (a.id === id ? { ...a, ...patch } : a)) }),
        () => supabase.from("work_areas").update(patch).eq("id", id),
      );
    },

    moveArea(id: string, beforeId: string | null) {
      const others = get().areas.filter((a) => a.id !== id).sort(byPosition);
      const position = positionBefore(others, beforeId);
      save(
        (d) => ({ ...d, areas: d.areas.map((a) => (a.id === id ? { ...a, position } : a)).sort(byPosition) }),
        () => supabase.from("work_areas").update({ position }).eq("id", id),
      );
    },

    deleteArea(id: string) {
      save(
        (d) => ({
          ...d,
          areas: d.areas.filter((a) => a.id !== id),
          cards: d.cards.map((c) => (c.area_id === id ? { ...c, area_id: null } : c)),
        }),
        () => supabase.from("work_areas").delete().eq("id", id),
      );
    },

    createPerson(name: string, isLead = false) {
      if (!name.trim()) return;
      const row: WorkPerson = {
        id: crypto.randomUUID(),
        name: name.trim(),
        initials: workInitials(name),
        color: isLead ? "purple" : "blue",
        is_lead: isLead,
        position: nextPosition(get().people),
      };
      save(
        (d) => ({ ...d, people: [...d.people, row] }),
        () => supabase.from("work_people").insert(row),
      );
    },

    updatePerson(id: string, patch: Partial<Pick<WorkPerson, "name" | "initials" | "color" | "is_lead">>) {
      save(
        (d) => ({ ...d, people: d.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) }),
        () => supabase.from("work_people").update(patch).eq("id", id),
      );
    },

    movePerson(id: string, beforeId: string | null) {
      const others = get().people.filter((p) => p.id !== id).sort(byPosition);
      const position = positionBefore(others, beforeId);
      save(
        (d) => ({ ...d, people: d.people.map((p) => (p.id === id ? { ...p, position } : p)).sort(byPosition) }),
        () => supabase.from("work_people").update({ position }).eq("id", id),
      );
    },

    deletePerson(id: string) {
      save(
        (d) => ({
          ...d,
          people: d.people.filter((p) => p.id !== id),
          cards: d.cards.map((c) => (c.owner_id === id ? { ...c, owner_id: null } : c)),
        }),
        () => supabase.from("work_people").delete().eq("id", id),
      );
    },
  };
  return actions;
}

/** Loads one card's History while it's open, newest first, and keeps it live. */
export function useWorkActivity(cardId: string | null) {
  const [rows, setRows] = useState<WorkActivity[]>([]);
  useEffect(() => {
    if (!cardId) return;
    let cancelled = false;
    const supabase = createClient();
    async function load() {
      const { data, error } = await supabase
        .from("work_card_activity")
        .select("*")
        .eq("card_id", cardId)
        .order("updated_at", { ascending: false })
        .limit(50);
      if (cancelled) return;
      if (error) console.error(error);
      setRows((data ?? []) as WorkActivity[]);
    }
    load();
    const channel = supabase
      .channel(`work-activity-${cardId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "work_card_activity", filter: `card_id=eq.${cardId}` },
        load,
      )
      .subscribe();
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [cardId]);
  return rows;
}

/** "moved this to Doing", "checked off 'Order parts'", ... */
export function workActivityLine(a: WorkActivity, columnLabel: (s: string) => string = workStatusLabel as (s: string) => string): string {
  const d = a.details;
  switch (a.action) {
    case "created":
      return "created this";
    case "renamed":
      return `renamed this to “${d.title}”`;
    case "notes_edited":
      return "edited the notes";
    case "status_changed":
      return `moved this to ${columnLabel(d.to ?? "")}`;
    case "due_date_changed":
      return d.to ? `set the due date to ${d.to}` : "cleared the due date";
    case "priority_changed":
      return d.to ? `set the priority to ${d.to}` : "cleared the priority";
    case "area_changed":
      return d.to ? `moved this to ${d.to}` : "removed this from its Area";
    case "owner_changed":
      return d.to ? `gave this to ${d.to}` : "cleared the owner";
    case "archived":
      return "archived this";
    case "restored":
      return "restored this";
    case "step_added":
      return `added the step “${d.title}”`;
    case "step_checked":
      return `checked off “${d.title}”`;
    case "step_unchecked":
      return `unchecked “${d.title}”`;
    case "step_renamed":
      return `renamed a step to “${d.to}”`;
    case "step_deleted":
      return `deleted the step “${d.title}”`;
    case "link_added":
      return `added the link “${d.name}”`;
    case "link_removed":
      return `removed the link “${d.name}”`;
    default:
      return a.action.replace(/_/g, " ");
  }
}
