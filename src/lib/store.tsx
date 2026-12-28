"use client";

import { keepUnchanged } from "@/lib/keep-unchanged";
import { LOOK_THEMES } from "./scenes";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { addDays, addInterval, fromISO, todayISO } from "@/lib/dates";
import { P1, OWNER_ID } from "@/lib/people";
import type {
  Attachment,
  Assignee,
  Card,
  Chore,
  ChoreCheck,
  EventFields,
  Folder,
  GoogleConnection,
  Item,
  LinkedCalendar,
  MaintenanceItem,
  Pet,
  Photo,
  PhotoOwner,
  Settings,
  ShoppingItem,
  Expense,
  InboxItem,
  HomeInfo,
  CardHomeInfo,
  CardLink,
  Category,
  Todo,
  TodoBuy,
  TodoItem,
  CardCategory,
  CardLinkReason,
  UserSettings,
  MenuLayout,
  Board,
  BoardBackground,
  Status,
  TaggedEvent,
  Vehicle,
} from "@/lib/types";
import { fileMime, fileSize, MAX_FILE_BYTES, personForUser } from "@/lib/files";
import { BOARDS, backgroundPhoto, priorityRank, taggedEventRow } from "@/lib/types";
import { notify } from "@/lib/notice";

// The whole board is small (two people), so we load all of it once, keep it in
// memory, and reload whenever Supabase Realtime says something changed.
// Edits update the screen immediately, then save in the background.

export type Data = {
  folders: Folder[];
  cards: Card[];
  items: Item[];
  photos: Photo[];
  attachments: Attachment[];
  maintenance: MaintenanceItem[];
  chores: Chore[];
  choreChecks: ChoreCheck[];
  /** Shopping lists on Projects cards. */
  shopping: ShoppingItem[];
  /** False until the shopping_items migration is applied; the Shopping section stays hidden. */
  shoppingReady: boolean;
  /** Money spent, mostly on Projects cards. */
  expenses: Expense[];
  /** False until the project_expenses_and_headings migration is applied: budgets, expenses
   * and checklist headings stay hidden. */
  expensesReady: boolean;
  /** Expenses on projects private to the other person, masked (private_expense_stubs). */
  privateExpenses: Expense[];
  /** False until the private_projects migration is applied; the Private switch stays hidden. */
  privateReady: boolean;
  /** Quick captures waiting in the Inbox. */
  inbox: InboxItem[];
  /** False until the inbox migration is applied; the Inbox stays hidden. */
  inboxReady: boolean;
  /** Home Info cards (the furnace, the electrical panel…) and which projects they're linked to. */
  homeInfo: HomeInfo[];
  cardHomeInfo: CardHomeInfo[];
  /** False until the home_info migration is applied; Home Info stays hidden. */
  homeInfoReady: boolean;
  /** False until the show_calendar migration is applied (then the switch shows in Settings). */
  calendarSwitchReady: boolean;
  /** To-dos in an Area (like Things), apart from projects. */
  todos: Todo[];
  /** False until the todos migration is applied; to-dos stay hidden. */
  todosReady: boolean;
  /** Sub-tasks and things to buy on to-dos (todo_extras migration). */
  todoItems: TodoItem[];
  todoBuys: TodoBuy[];
  /** False until the todo_extras migration is applied; a to-do keeps just When and Delete. */
  todoExtrasReady: boolean;
  /** False until the todo_when migration is applied; a to-do's When card has no This Evening or Someday. */
  todoWhenReady: boolean;
  todoRepeatReady: boolean;
  /** Categories for projects (like Things' tags) and which projects have them. */
  categories: Category[];
  cardCategories: CardCategory[];
  /** False until the categories migration is applied; Categories stay hidden. */
  categoriesReady: boolean;
  /** Links between Projects cards. */
  cardLinks: CardLink[];
  /** False until the card_links migration is applied; the Related cards block stays hidden. */
  cardLinksReady: boolean;
  vehicles: Vehicle[];
  pets: Pet[];
  linkedCalendars: LinkedCalendar[];
  events: TaggedEvent[];
  googleConnections: GoogleConnection[];
  settings: Settings;
  /** This person's own look. */
  mine: UserSettings;
  /** Everyone's rows, to tell if a background photo is still used. */
  userSettings: UserSettings[];
};

const DEFAULT_LOOK: UserSettings = {
  user_id: "",
  accent: "green",
  projects_background: null,
  maintenance_background: null,
  calendar_background: null,
  work_background: null,
  look_theme: null,
  photo_blur: false,
};

const EMPTY: Data = {
  folders: [],
  cards: [],
  items: [],
  photos: [],
  attachments: [],
  maintenance: [],
  chores: [],
  choreChecks: [],
  shopping: [],
  shoppingReady: false,
  expenses: [],
  expensesReady: false,
  privateExpenses: [],
  privateReady: false,
  inbox: [],
  inboxReady: false,
  homeInfo: [],
  cardHomeInfo: [],
  homeInfoReady: false,
  calendarSwitchReady: false,
  cardLinks: [],
  cardLinksReady: false,
  categories: [],
  cardCategories: [],
  categoriesReady: false,
  todos: [],
  todosReady: false,
  todoItems: [],
  todoBuys: [],
  todoExtrasReady: false,
  todoWhenReady: false,
  todoRepeatReady: false,
  vehicles: [],
  pets: [],
  linkedCalendars: [],
  events: [],
  googleConnections: [],
  settings: { auto_archive_days: 7 },
  mine: DEFAULT_LOOK,
  userSettings: [],
};

type Store = Data & {
  loading: boolean;
  /** Every expense, including ones on owner-only projects and masked private ones (Finance totals count them all). */
  allExpenses: Expense[];
  actions: ReturnType<typeof makeActions>;
};

const StoreContext = createContext<Store | null>(null);

// Every table reload() reads that's in Realtime's supabase_realtime publication.
// google_accounts (read through google_connections()) is left out on purpose: it's
// server-only and not published, and asking to listen to it could break the channel.
const SHARED_TABLES = [
  "folders",
  "cards",
  "checklist_items",
  "photos",
  "attachments",
  "maintenance_items",
  "vehicles",
  "pets",
  "linked_calendars",
  "events",
  "app_settings",
  "user_settings",
] as const;

// The Chores tables get their own channel: until their migration is applied they don't
// exist, and a missing table must not break the main channel's live sync.
const CHORE_TABLES = ["chores", "chore_checks"] as const;

// Same for shopping lists: the table doesn't exist until its migration is applied.
const SHOPPING_TABLES = ["shopping_items", "inbox_items"] as const;
// Expenses load on their own (2026-11-21): with both of us adding receipts, each one used to
// reload every table in the app on both devices.
const EXPENSE_TABLES = ["expenses"] as const;

// Same for card links.
const CARD_LINK_TABLES = ["card_links"] as const;

// Same for Categories.
const CATEGORY_TABLES = ["categories", "card_categories"] as const;

// Same for to-dos (a missing table would break the categories channel's live sync).
const TODO_TABLES = ["todos"] as const;

// Same for a to-do's sub-tasks and things to buy.
const TODO_EXTRA_TABLES = ["todo_items", "todo_buys"] as const;

// Same for Home Info.
const HOME_INFO_TABLES = ["home_info", "card_home_info"] as const;

const byPosition = <T extends { position: number }>(a: T, b: T) =>
  a.position - b.position;

/** The position changes that put `id` before `beforeId` (or last) in `list` (in position order).
 * Usually one move halfway between its new neighbors; tied positions get the list renumbered. */
function placeMoves<T extends { id: string; position: number }>(id: string, beforeId: string | null, list: T[]) {
  const others = list.filter((t) => t.id !== id);
  const index = beforeId ? others.findIndex((t) => t.id === beforeId) : -1;
  const at = index === -1 ? others.length : index;
  const prev = others[at - 1]?.position;
  const next = others[at]?.position;
  if (prev === undefined || next === undefined || prev < next) {
    const position = prev === undefined ? (next ?? 1) - 1 : next === undefined ? prev + 1 : (prev + next) / 2;
    return [{ id, position }];
  }
  const order = [...others.slice(0, at).map((t) => t.id), id, ...others.slice(at).map((t) => t.id)];
  const base = Math.min(...list.map((t) => t.position));
  return order
    .map((tid, i) => ({ id: tid, position: base + i }))
    .filter((m) => list.find((t) => t.id === m.id)?.position !== m.position || m.id === id);
}

/**
 * the other person only sees Projects cards assigned to her or Both (and unassigned ones); cards
 * assigned to the owner alone, with their steps, files, photos, shopping, spending, links and
 * Categories, are left out of her screens. the owner sees everything. Actions still work on
 * the full data, so positions and moves stay right.
 */
function forViewer(data: Data): Data {
  const uid = data.mine.user_id;
  if (!uid || uid === OWNER_ID) return data;
  const hidden = new Set(data.cards.filter((c) => c.assignee === P1).map((c) => c.id));
  if (hidden.size === 0) return data;
  const keep = (id: string | null | undefined) => !id || !hidden.has(id);
  const items = data.items.filter((i) => keep(i.card_id));
  const itemIds = new Set(items.map((i) => i.id));
  const onVisible = (x: { card_id: string | null; item_id: string | null }) =>
    x.card_id ? keep(x.card_id) : !x.item_id || itemIds.has(x.item_id);
  // An Area whose projects are all owner-only (like the Claude Area) is his alone too, so
  // it and its to-dos leave her screens. An Area with no projects yet still shows.
  const privateAreas = new Set(
    data.folders
      .filter((f) => {
        const mine = data.cards.filter((c) => c.folder_id === f.id);
        return mine.length > 0 && mine.every((c) => hidden.has(c.id));
      })
      .map((f) => f.id),
  );
  return {
    ...data,
    folders: data.folders.filter((f) => !privateAreas.has(f.id)),
    todos: data.todos.filter((t) => !privateAreas.has(t.folder_id)),
    // A project of hers that sits right after a hidden Area shows at the top instead of vanishing.
    cards: data.cards
      .filter((c) => !hidden.has(c.id))
      .map((c) => (c.home_after && privateAreas.has(c.home_after) ? { ...c, home_after: null } : c)),
    items,
    photos: data.photos.filter(onVisible),
    attachments: data.attachments.filter(onVisible),
    shopping: data.shopping.filter((x) => keep(x.card_id)),
    expenses: data.expenses.filter((x) => keep(x.card_id)),
    cardCategories: data.cardCategories.filter((x) => keep(x.card_id)),
    cardHomeInfo: data.cardHomeInfo.filter((x) => keep(x.card_id)),
    cardLinks: data.cardLinks.filter((x) => keep(x.from_card) && keep(x.to_card)),
  };
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>(EMPTY);
  const [loading, setLoading] = useState(true);
  // Created once; holds the latest data so actions can read it right after an edit.
  const [engine] = useState(() => createEngine(setData, () => setLoading(false)));

  useEffect(() => {
    const { supabase, reload, reloadExpenses } = engine;
    // Initial load runs outside the effect body so setState isn't synchronous.
    const first = setTimeout(reload, 0);

    // Many edits arrive in bursts, so wait a moment and reload once.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reloadSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(reload, 250);
    };

    // Only the tables loaded here. (Not the whole schema: the Work tables
    // have their own store, and the other person's phone shouldn't listen to them at all.)
    let channel = supabase.channel("board");
    for (const table of SHARED_TABLES) {
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, reloadSoon);
    }
    // The first SUBSCRIBED is the normal start. A later one means the live connection dropped
    // and came back (a laptop lid, a wifi blip), and whatever changed in between never arrived:
    // load again to catch up.
    let joined = false;
    channel.subscribe((status) => {
      if (status !== "SUBSCRIBED") return;
      if (joined) reloadSoon();
      joined = true;
    });

    let choreChannel = supabase.channel("chores");
    for (const table of CHORE_TABLES) {
      choreChannel = choreChannel.on("postgres_changes", { event: "*", schema: "public", table }, reloadSoon);
    }
    choreChannel.subscribe();

    let shoppingChannel = supabase.channel("shopping");
    for (const table of SHOPPING_TABLES) {
      shoppingChannel = shoppingChannel.on("postgres_changes", { event: "*", schema: "public", table }, reloadSoon);
    }
    shoppingChannel.subscribe();

    // Expenses: only the expenses load again, not the whole app.
    let expenseTimer: ReturnType<typeof setTimeout> | undefined;
    let expenseChannel = supabase.channel("expenses");
    for (const table of EXPENSE_TABLES) {
      expenseChannel = expenseChannel.on("postgres_changes", { event: "*", schema: "public", table }, () => {
        clearTimeout(expenseTimer);
        expenseTimer = setTimeout(reloadExpenses, 250);
      });
    }
    expenseChannel.subscribe();

    let homeInfoChannel = supabase.channel("home-info");
    for (const table of HOME_INFO_TABLES) {
      homeInfoChannel = homeInfoChannel.on("postgres_changes", { event: "*", schema: "public", table }, reloadSoon);
    }
    homeInfoChannel.subscribe();

    let linksChannel = supabase.channel("card-links");
    for (const table of CARD_LINK_TABLES) {
      linksChannel = linksChannel.on("postgres_changes", { event: "*", schema: "public", table }, reloadSoon);
    }
    linksChannel.subscribe();

    let categoriesChannel = supabase.channel("categories");
    for (const table of CATEGORY_TABLES) {
      categoriesChannel = categoriesChannel.on("postgres_changes", { event: "*", schema: "public", table }, reloadSoon);
    }
    categoriesChannel.subscribe();

    let todosChannel = supabase.channel("todos");
    for (const table of TODO_TABLES) {
      todosChannel = todosChannel.on("postgres_changes", { event: "*", schema: "public", table }, reloadSoon);
    }
    todosChannel.subscribe();

    let todoExtrasChannel = supabase.channel("todo-extras");
    for (const table of TODO_EXTRA_TABLES) {
      todoExtrasChannel = todoExtrasChannel.on("postgres_changes", { event: "*", schema: "public", table }, reloadSoon);
    }
    todoExtrasChannel.subscribe();

    // Phones pause live connections in the background; catch up on return.
    const onVisible = () => {
      if (document.visibilityState === "visible") reloadSoon();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearTimeout(first);
      clearTimeout(timer);
      clearTimeout(expenseTimer);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
      supabase.removeChannel(choreChannel);
      supabase.removeChannel(shoppingChannel);
      supabase.removeChannel(expenseChannel);
      supabase.removeChannel(linksChannel);
      supabase.removeChannel(categoriesChannel);
      supabase.removeChannel(todosChannel);
      supabase.removeChannel(todoExtrasChannel);
      supabase.removeChannel(homeInfoChannel);
    };
  }, [engine]);

  const value = useMemo(
    () => ({ ...forViewer(data), allExpenses: [...data.expenses, ...data.privateExpenses], loading, actions: engine.actions }),
    [data, loading, engine],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

/**
 * Fake data for the local-only preview page (/tagged3-gallery): no database, no login.
 * Edits change the screen only (every save "succeeds" without going anywhere).
 */
export function PreviewDataProvider({ seed, children }: { seed: Partial<Data>; children: React.ReactNode }) {
  const [state, setState] = useState<Data>(() => ({ ...EMPTY, ...seed }));
  const [actions] = useState(() => {
    let current: Data = { ...EMPTY, ...seed };
    const set: SetData = (change) => {
      current = change(current);
      setState(current);
    };
    // Anything called on it is chainable and awaits to { data: null, error: null }.
    const done = Promise.resolve({ data: null, error: null });
    const fake: unknown = new Proxy(function () {}, {
      get: (_t, key) => (key === "then" ? done.then.bind(done) : fake),
      apply: () => fake,
    });
    return makeActions(fake as Supabase, set, () => current, async () => {});
  });
  const value = useMemo(() => ({ ...state, allExpenses: state.expenses, loading: false, actions }), [state, actions]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

function createEngine(publish: (d: Data) => void, onLoaded: () => void) {
  const supabase = createClient();
  let current = EMPTY;
  const setData: SetData = (change) => {
    const next = change(current);
    if (next === current) return;
    current = next;
    publish(current);
  };

  // Counts expense loads, so an older answer (from this load or the full one) never replaces a
  // newer one.
  let expenseLoads = 0;
  let loadedOnce = false;
  type Stub = { id: string; amount: number; spent_on: string; paid_by: Expense["paid_by"]; created_at: string };
  const expenseRows = (rows: Expense[]) => rows.map((e) => ({ ...e, amount: Number(e.amount) }));
  const stubRows = (rows: Stub[]): Expense[] =>
    rows.map((e) => ({
      ...e,
      amount: Number(e.amount),
      card_id: null,
      store: "",
      category: "Other",
      budget_category: "Other",
      note: "",
      receipt_path: null,
      hidden: true,
    })) as Expense[];

  /** Just the expenses (and the masked ones on the other person's private projects). */
  async function reloadExpenses() {
    // Before the first full load there's nothing to add them to; that load brings them.
    if (!loadedOnce) return;
    const mine = ++expenseLoads;
    const [expenses, privateStubs] = await Promise.all([
      supabase.from("expenses").select("*").order("spent_on", { ascending: false }),
      supabase.rpc("private_expense_stubs"),
    ]);
    if (mine !== expenseLoads || expenses.error) return;
    setData((prev) =>
      keepUnchanged(prev, {
        ...prev,
        expenses: expenseRows(expenses.data as Expense[]),
        privateExpenses: privateStubs.error ? prev.privateExpenses : stubRows(privateStubs.data as Stub[]),
      }),
    );
  }

  async function reload() {
    const expensesAt = expenseLoads;
    const { data: session } = await supabase.auth.getSession();
    const uid = session.session?.user.id ?? "";
    const [folders, cards, items, photos, attachments, maintenance, chores, choreChecks, shopping, expenses, inbox, cardLinks, vehicles, pets, linked, events, google, settings, looks, homeInfo, cardHomeInfo, calendarSwitch, categories, cardCategories, todos, privateStubs, todoItems, todoBuys, todoWhen, todoRepeat] = await Promise.all([
      supabase.from("folders").select("*"),
      supabase.from("cards").select("*"),
      supabase.from("checklist_items").select("*"),
      supabase.from("photos").select("*"),
      supabase.from("attachments").select("*").order("created_at"),
      supabase.from("maintenance_items").select("*").order("next_due"),
      supabase.from("chores").select("*"),
      supabase.from("chore_checks").select("*"),
      supabase.from("shopping_items").select("*"),
      supabase.from("expenses").select("*").order("spent_on", { ascending: false }),
      supabase.from("inbox_items").select("*").order("created_at", { ascending: false }),
      supabase.from("card_links").select("*"),
      supabase.from("vehicles").select("*"),
      supabase.from("pets").select("*"),
      supabase.from("linked_calendars").select("*").order("created_at"),
      supabase.from("events").select("*"),
      supabase.rpc("google_connections"),
      supabase.from("app_settings").select("auto_archive_days").single(),
      supabase.from("user_settings").select("*"),
      supabase.from("home_info").select("*"),
      supabase.from("card_home_info").select("*"),
      // Its own query, so a missing column (before the show_calendar migration) breaks nothing.
      supabase.from("app_settings").select("show_calendar").single(),
      // Categories: hidden until the categories migration is applied.
      supabase.from("categories").select("*"),
      supabase.from("card_categories").select("*"),
      // To-dos in an Area: hidden until the todos migration is applied.
      supabase.from("todos").select("*"),
      // Masked expenses on the other person's private projects: hidden until the
      // private_projects migration is applied (it also brings the Private switch).
      supabase.rpc("private_expense_stubs"),
      // A to-do's sub-tasks and things to buy: hidden until the todo_extras migration is applied.
      supabase.from("todo_items").select("*"),
      supabase.from("todo_buys").select("*"),
      // A to-do's This Evening and Someday: the old When card until the todo_when migration is applied.
      supabase.from("todos").select("someday").limit(1),
      // Repeating to-dos: hidden until the comments_templates_filters migration is applied.
      supabase.from("todos").select("repeat_count").limit(1),
    ]);
    const error =
      folders.error ||
      cards.error ||
      items.error ||
      photos.error ||
      attachments.error ||
      maintenance.error ||
      vehicles.error ||
      pets.error ||
      linked.error ||
      events.error ||
      google.error ||
      settings.error ||
      looks.error;
    if (error) {
      console.error(error);
      return;
    }
    // Each person's saved button color and glow stay in the table untouched; since the shared
    // theme (2026-11-12) the accent comes from the look, so they aren't applied any more.
    const looksData = looks.data as UserSettings[];
    setData((prev) => keepUnchanged(prev, {
      folders: (folders.data as Folder[]).sort(byPosition),
      cards: (cards.data as Card[]).sort(byPosition),
      items: (items.data as Item[]).sort(byPosition),
      photos: photos.data as Photo[],
      attachments: attachments.data as Attachment[],
      maintenance: maintenance.data as MaintenanceItem[],
      // Before the chores migration is applied these error out; treat that as "no chores".
      chores: chores.error ? [] : (chores.data as Chore[]).sort(byPosition),
      choreChecks: choreChecks.error ? [] : (choreChecks.data as ChoreCheck[]),
      // Same for shopping lists: hidden until the shopping_items migration is applied.
      shopping: shopping.error ? [] : (shopping.data as ShoppingItem[]).sort(byPosition),
      shoppingReady: !shopping.error,
      // Same for budgets, expenses and checklist headings (one migration).
      // An expenses-only load finished while this one was running: its rows are newer.
      expenses: expensesAt !== expenseLoads ? prev.expenses : expenses.error ? [] : expenseRows(expenses.data as Expense[]),
      expensesReady: !expenses.error,
      privateExpenses: expensesAt !== expenseLoads ? prev.privateExpenses : privateStubs.error ? [] : stubRows(privateStubs.data as Stub[]),
      privateReady: !privateStubs.error,
      inbox: inbox.error ? [] : (inbox.data as InboxItem[]),
      // Same for Home Info: hidden until the home_info migration is applied.
      homeInfo: homeInfo.error ? [] : (homeInfo.data as HomeInfo[]).sort(byPosition),
      cardHomeInfo: cardHomeInfo.error ? [] : (cardHomeInfo.data as CardHomeInfo[]),
      homeInfoReady: !homeInfo.error && !cardHomeInfo.error,
      inboxReady: !inbox.error,
      // Same for card links: hidden until the card_links migration is applied.
      cardLinks: cardLinks.error ? [] : (cardLinks.data as CardLink[]),
      cardLinksReady: !cardLinks.error,
      categories: categories.error ? [] : (categories.data as Category[]).sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)),
      cardCategories: cardCategories.error ? [] : (cardCategories.data as CardCategory[]),
      categoriesReady: !categories.error && !cardCategories.error,
      todos: todos.error ? [] : (todos.data as Todo[]).sort(byPosition),
      todosReady: !todos.error,
      todoItems: todoItems.error ? [] : (todoItems.data as TodoItem[]).sort(byPosition),
      todoBuys: todoBuys.error ? [] : (todoBuys.data as TodoBuy[]).map((b) => ({ ...b, price: b.price == null ? null : Number(b.price) })).sort(byPosition),
      todoExtrasReady: !todoItems.error && !todoBuys.error,
      todoWhenReady: !todoWhen.error,
      todoRepeatReady: !todoRepeat.error,
      vehicles: (vehicles.data as Vehicle[]).sort(byPosition),
      pets: (pets.data as Pet[]).sort(byPosition),
      linkedCalendars: linked.data as LinkedCalendar[],
      events: events.data as TaggedEvent[],
      googleConnections: google.data as GoogleConnection[],
      settings: { ...(settings.data as Settings), show_calendar: calendarSwitch.error ? false : !!(calendarSwitch.data as { show_calendar?: boolean })?.show_calendar },
      calendarSwitchReady: !calendarSwitch.error,
      mine: looksData.find((l) => l.user_id === uid) ?? { ...DEFAULT_LOOK, user_id: uid },
      userSettings: looksData,
    }));
    loadedOnce = true;
    onLoaded();
  }

  const actions = makeActions(supabase, setData, () => current, reload);
  return { supabase, reload, reloadExpenses, actions };
}

export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside DataProvider");
  return store;
}

/** The shared switch for the in-app Calendar tab (off by default; Settings → Calendar). */
export function useShowCalendar() {
  return !!useStore().settings.show_calendar;
}

type Supabase = ReturnType<typeof createClient>;
type SetData = (change: (d: Data) => Data) => void;

function makeActions(
  supabase: Supabase,
  setData: SetData,
  get: () => Data,
  reload: () => Promise<void>,
) {
  // Apply a change on screen, save it, and undo (by reloading) if saving fails.
  async function save(
    local: (d: Data) => Data,
    remote: () => PromiseLike<{ error: unknown }>,
  ) {
    setData(local);
    const { error } = await remote();
    if (error) {
      console.error(error);
      alert("That change didn't save. Check your connection and try again.");
      await reload();
      return false;
    }
    return true;
  }

  const nextPosition = (list: { position: number }[]) =>
    list.length ? Math.max(...list.map((x) => x.position)) + 1 : 1;

  async function removePhotoFiles(paths: string[]) {
    if (paths.length) await supabase.storage.from("photos").remove(paths);
  }

  // All photos and files on an item and on its sub-tasks.
  function photoPathsForItems(itemIds: Set<string>) {
    const d = get();
    return [...d.photos, ...d.attachments]
      .filter((p) => p.item_id && itemIds.has(p.item_id))
      .map((p) => p.path);
  }

  // A repeating to-do checked off → the next one it made (for Undo).
  const repeatNext = new Map<string, string>();

  const actions = {
    // ---------- Folders ----------
    createFolder(name: string) {
      const folder: Folder = {
        id: crypto.randomUUID(),
        name: name.trim(),
        emoji: null,
        position: nextPosition(get().folders),
      };
      save(
        (d) => ({ ...d, folders: [...d.folders, folder] }),
        () => supabase.from("folders").insert(folder),
      );
      return folder.id;
    },

    renameFolder(id: string, name: string) {
      save(
        (d) => ({
          ...d,
          folders: d.folders.map((f) => (f.id === id ? { ...f, name } : f)),
        }),
        () => supabase.from("folders").update({ name }).eq("id", id),
      );
    },

    setFolderEmoji(id: string, emoji: string | null) {
      save(
        (d) => ({
          ...d,
          folders: d.folders.map((f) => (f.id === id ? { ...f, emoji } : f)),
        }),
        () => supabase.from("folders").update({ emoji }).eq("id", id),
      );
    },

    /** The categories an Area remembers, so projects added to it later get them too. */
    setFolderCategories(id: string, category_ids: string[]) {
      save(
        (d) => ({ ...d, folders: d.folders.map((f) => (f.id === id ? { ...f, category_ids } : f)) }),
        () => supabase.from("folders").update({ category_ids }).eq("id", id),
      );
    },

    /** Move an Area in the list, just above another one (or to the end). */
    moveFolder(id: string, beforeId: string | null) {
      const others = get().folders.filter((f) => f.id !== id);
      const index = beforeId ? others.findIndex((f) => f.id === beforeId) : -1;
      let position: number;
      if (index === -1) {
        position = nextPosition(others);
      } else {
        const after = others[index].position;
        const before = index > 0 ? others[index - 1].position : after - 1;
        position = (before + after) / 2;
      }
      save(
        (d) => ({
          ...d,
          folders: d.folders
            .map((f) => (f.id === id ? { ...f, position } : f))
            .sort(byPosition),
        }),
        () => supabase.from("folders").update({ position }).eq("id", id),
      );
    },

    deleteFolder(id: string) {
      save(
        (d) => ({
          ...d,
          folders: d.folders.filter((f) => f.id !== id),
          cards: d.cards.map((c) =>
            c.folder_id === id ? { ...c, folder_id: null } : c,
          ),
          // An Area's to-dos go with it (the database cascades too).
          todos: d.todos.filter((t) => t.folder_id !== id),
        }),
        () => supabase.from("folders").delete().eq("id", id),
      );
    },

    // ---------- Cards ----------
    createCard(title: string, status: Status, folderId: string | null, assignee: Assignee | null = null, exact = false, privateTo: string | null = null) {
      // New cards have no due date yet, so ones meant for Up Next start in Backlog (unless
      // `exact`, like a project typed into the phone Home list, which should stay in view).
      if (status === "todo" && !exact) status = "someday";
      // A new project in an Area that's all owner-only (like the Claude Area) is his too,
      // so it doesn't show up on the other person's screens and unhide the Area for her.
      if (assignee === null && folderId) {
        const inArea = get().cards.filter((c) => c.folder_id === folderId);
        if (inArea.length > 0 && inArea.every((c) => c.assignee === P1)) assignee = P1;
      }
      const card: Card = {
        id: crypto.randomUUID(),
        title: title.trim(),
        notes: "",
        status,
        due_date: null,
        assignee,
        priority: "medium",
        obsidian_url: null,
        drive_url: null,
        folder_id: folderId,
        ...(privateTo ? { private_to: privateTo } : {}),
        position: nextPosition(get().cards.filter((c) => c.status === status)),
        completed_at: status === "done" ? new Date().toISOString() : null,
        archived_at: null,
        created_at: new Date().toISOString(),
      };
      const { id, title: t, status: s, folder_id, position } = card;
      save(
        (d) => ({ ...d, cards: [...d.cards, card] }),
        () =>
          supabase
            .from("cards")
            // A New Private Project is private from the start, so the other phone never gets it.
            .insert({ id, title: t, status: s, folder_id, position, assignee, ...(privateTo ? { private_to: privateTo } : {}) }),
      );
      return card.id;
    },

    updateCard(
      id: string,
      patch: Partial<
        Pick<
          Card,
          | "title"
          | "notes"
          | "due_date"
          | "assignee"
          | "private_to"
          | "priority"
          | "obsidian_url"
          | "drive_url"
          | "folder_id"
          | "budget"
          | "repeat_count"
          | "repeat_unit"
          | "due_time"
          | "start_date"
          | "start_time"
          | "remind_constant"
          | "repeat_weekdays"
        >
      >,
    ) {
      // A Backlog card that gets a due date moves to the end of its group in Up Next.
      const card = get().cards.find((c) => c.id === id);
      const change: Partial<Card> = { ...patch };
      if (card?.status === "someday" && patch.due_date) {
        change.status = "todo";
        change.position = nextPosition(
          get().cards.filter((c) => c.status === "todo" && !c.archived_at),
        );
      }
      save(
        (d) => ({
          ...d,
          cards: d.cards.map((c) => (c.id === id ? { ...c, ...change } : c)),
        }),
        () => supabase.from("cards").update(change).eq("id", id),
      );
    },

    /**
     * Move a card to a column, optionally just above another card. Columns sort by
     * priority first, so it only lands above a card with the same priority; otherwise
     * it goes to the end of its priority group.
     */
    moveCard(id: string, status: Status, beforeId?: string | null) {
      const card = get().cards.find((c) => c.id === id);
      const rank = card ? priorityRank(card) : 0;
      const group = get()
        .cards.filter(
          (c) =>
            c.status === status && !c.archived_at && c.id !== id && priorityRank(c) === rank,
        )
        .sort(byPosition);
      let position: number;
      const index = beforeId ? group.findIndex((c) => c.id === beforeId) : -1;
      if (index === -1) {
        position = nextPosition(group);
      } else {
        const after = group[index].position;
        const before = index > 0 ? group[index - 1].position : after - 1;
        position = (before + after) / 2;
      }
      const completed_at =
        status !== "done"
          ? null
          : card?.status === "done"
            ? card.completed_at
            : new Date().toISOString();
      save(
        (d) => ({
          ...d,
          cards: d.cards
            .map((c) =>
              c.id === id ? { ...c, status, position, completed_at } : c,
            )
            .sort(byPosition),
        }),
        () => supabase.from("cards").update({ status, position }).eq("id", id),
      );
      // A repeating card that just got done makes its next one.
      if (status === "done" && card && card.status !== "done" && card.repeat_count && card.repeat_unit) {
        actions.repeatCard(card);
      }
    },

    /** Puts a card before `beforeId` (or last) in a list shown in position order, like the
     *  phone Home's projects in an Area or with none. Only its position changes, plus its Area
     *  when `folderId` is given (dragged into another Area, or out to none). */
    placeCard(id: string, beforeId: string | null, list: Card[], patch: Partial<Pick<Card, "folder_id" | "home_after">> = {}) {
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
        moves = order.map((cid, i) => ({ id: cid, position: base + i })).filter((m) => list.find((c) => c.id === m.id)?.position !== m.position || m.id === id);
      }
      const byId = new Map(moves.map((m) => [m.id, m.position]));
      const area = patch;
      save(
        (d) => ({
          ...d,
          cards: d.cards.map((c) => (byId.has(c.id) ? { ...c, position: byId.get(c.id)!, ...(c.id === id ? area : {}) } : c)).sort(byPosition),
        }),
        () =>
          Promise.all(
            moves.map((m) => supabase.from("cards").update({ position: m.position, ...(m.id === id ? area : {}) }).eq("id", m.id)),
          ).then((r) => r.find((x) => x.error) ?? r[0]),
      );
    },

    /** The next copy of a repeating card: due one interval later, steps unchecked, in Up Next. */
    repeatCard(card: Card) {
      // Every weekday: the next Monday to Friday after the last due date.
      let due = addInterval(card.due_date ?? todayISO(), card.repeat_count!, card.repeat_unit!);
      if (card.repeat_weekdays) {
        due = addDays(card.due_date ?? todayISO(), 1);
        while ([0, 6].includes(fromISO(due).getDay())) due = addDays(due, 1);
      }
      const copy: Card = {
        ...card,
        id: crypto.randomUUID(),
        status: "todo",
        due_date: due,
        completed_at: null,
        archived_at: null,
        created_at: new Date().toISOString(),
        position: nextPosition(get().cards.filter((c) => c.status === "todo" && !c.archived_at)),
      };
      const steps = get().items.filter((i) => i.card_id === card.id && !i.parent_id);
      const newItems: Item[] = steps.map((i) => ({
        id: crypto.randomUUID(),
        card_id: copy.id,
        parent_id: null,
        title: i.title,
        details: i.details,
        done: false,
        position: i.position,
        ...(i.is_heading ? { is_heading: true } : {}),
      }));
      save(
        (d) => ({ ...d, cards: [...d.cards, copy].sort(byPosition), items: [...d.items, ...newItems] }),
        async () => {
          const res = await supabase.from("cards").insert({
            id: copy.id,
            title: copy.title,
            notes: copy.notes,
            status: copy.status,
            due_date: copy.due_date,
            assignee: copy.assignee,
            priority: copy.priority,
            obsidian_url: copy.obsidian_url,
            drive_url: copy.drive_url,
            folder_id: copy.folder_id,
            position: copy.position,
            ...(copy.budget !== undefined ? { budget: copy.budget } : {}),
            repeat_count: copy.repeat_count,
            repeat_unit: copy.repeat_unit,
            // Only sent when set, so repeats still save before the matrix_and_dates migration.
            ...(copy.repeat_weekdays ? { repeat_weekdays: true } : {}),
            ...(copy.due_time ? { due_time: copy.due_time } : {}),
          });
          if (res.error || !newItems.length) return res;
          return supabase.from("checklist_items").insert(newItems);
        },
      );
    },

    archiveCard(id: string) {
      const archived_at = new Date().toISOString();
      save(
        (d) => ({
          ...d,
          cards: d.cards.map((c) => (c.id === id ? { ...c, archived_at } : c)),
        }),
        () => supabase.from("cards").update({ archived_at }).eq("id", id),
      );
    },

    /** Archives several cards at once (the Done column's Archive all). */
    archiveCards(ids: string[]) {
      if (!ids.length) return;
      const archived_at = new Date().toISOString();
      const set = new Set(ids);
      save(
        (d) => ({ ...d, cards: d.cards.map((c) => (set.has(c.id) ? { ...c, archived_at } : c)) }),
        () => supabase.from("cards").update({ archived_at }).in("id", ids),
      );
    },

    /** Undo for Archive all: puts the cards back exactly as they were (Done clock untouched). */
    unarchiveCards(ids: string[]) {
      if (!ids.length) return;
      const set = new Set(ids);
      save(
        (d) => ({ ...d, cards: d.cards.map((c) => (set.has(c.id) ? { ...c, archived_at: null } : c)) }),
        () => supabase.from("cards").update({ archived_at: null }).in("id", ids),
      );
    },

    restoreCard(id: string) {
      save(
        (d) => ({
          ...d,
          cards: d.cards.map((c) =>
            c.id === id
              ? {
                  ...c,
                  archived_at: null,
                  completed_at: c.status === "done" ? new Date().toISOString() : null,
                }
              : c,
          ),
        }),
        () => supabase.from("cards").update({ archived_at: null }).eq("id", id),
      );
    },

    async deleteCard(id: string) {
      const itemIds = new Set(
        get().items.filter((i) => i.card_id === id).map((i) => i.id),
      );
      await removePhotoFiles([
        ...photoPathsForItems(itemIds),
        ...[...get().photos, ...get().attachments].filter((p) => p.card_id === id).map((p) => p.path),
      ]);
      save(
        (d) => ({
          ...d,
          cards: d.cards.filter((c) => c.id !== id),
          items: d.items.filter((i) => i.card_id !== id),
          shopping: d.shopping.filter((i) => i.card_id !== id),
          expenses: d.expenses.map((e) => (e.card_id === id ? { ...e, card_id: null } : e)),
          cardLinks: d.cardLinks.filter((l) => l.from_card !== id && l.to_card !== id),
          cardCategories: d.cardCategories.filter((cc) => cc.card_id !== id),
          photos: d.photos.filter((p) => p.card_id !== id && !itemIds.has(p.item_id!)),
          attachments: d.attachments.filter((a) => a.card_id !== id && !itemIds.has(a.item_id!)),
        }),
        () => supabase.from("cards").delete().eq("id", id),
      );
    },

    // ---------- Checklist steps and sub-tasks ----------
    createItem(cardId: string, parentId: string | null, title: string, isHeading = false, details = "") {
      const siblings = get().items.filter(
        (i) => i.card_id === cardId && i.parent_id === parentId,
      );
      const item: Item = {
        id: crypto.randomUUID(),
        card_id: cardId,
        parent_id: parentId,
        title: title.trim(),
        details,
        done: false,
        position: nextPosition(siblings),
        // Only sent when it's a heading, so steps still save before the migration is applied.
        ...(isHeading ? { is_heading: true } : {}),
      };
      save(
        (d) => ({ ...d, items: [...d.items, item] }),
        () => supabase.from("checklist_items").insert(item),
      );
      return item.id;
    },

    updateItem(
      id: string,
      patch: Partial<Pick<Item, "title" | "details" | "done" | "when_on" | "obsidian_url" | "drive_url">>,
    ) {
      save(
        (d) => ({
          ...d,
          items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
        }),
        () => supabase.from("checklist_items").update(patch).eq("id", id),
      );
    },

    /** The same change on several steps or sub-tasks at once (picked rows: Mark done, When). */
    updateItems(ids: string[], patch: Partial<Pick<Item, "done" | "when_on">>) {
      if (!ids.length) return;
      const set = new Set(ids);
      save(
        (d) => ({ ...d, items: d.items.map((i) => (set.has(i.id) ? { ...i, ...patch } : i)) }),
        () => supabase.from("checklist_items").update(patch).in("id", ids),
      );
    },

    /** Picked rows' Move: steps to the end of another project's checklist (their sub-tasks,
     *  photos, files and things to buy go with them), or sub-tasks under another step. */
    moveItemsTo(ids: string[], cardId: string, parentId: string | null) {
      if (!ids.length) return;
      const set = new Set(ids);
      const subIds = get().items.filter((i) => i.parent_id && set.has(i.parent_id)).map((i) => i.id);
      const base = nextPosition(get().items.filter((i) => i.card_id === cardId && i.parent_id === parentId));
      const ordered = get().items.filter((i) => set.has(i.id)).sort(byPosition);
      const pos = new Map(ordered.map((i, n) => [i.id, base + n]));
      const subSet = new Set(subIds);
      save(
        (d) => ({
          ...d,
          items: d.items
            .map((i) =>
              set.has(i.id) ? { ...i, card_id: cardId, parent_id: parentId, position: pos.get(i.id)! } : subSet.has(i.id) ? { ...i, card_id: cardId } : i,
            )
            .sort(byPosition),
          shopping: d.shopping.map((s) => (s.item_id && set.has(s.item_id) ? { ...s, card_id: cardId } : s)),
        }),
        async () => {
          for (const i of ordered) {
            const r = await supabase.from("checklist_items").update({ card_id: cardId, parent_id: parentId, position: pos.get(i.id)! }).eq("id", i.id);
            if (r.error) return r;
          }
          if (subIds.length) {
            const r = await supabase.from("checklist_items").update({ card_id: cardId }).in("id", subIds);
            if (r.error) return r;
          }
          if (get().shoppingReady) {
            const r = await supabase.from("shopping_items").update({ card_id: cardId }).in("item_id", ids);
            if (r.error) return r;
          }
          return { error: null };
        },
      );
    },

    /** Move a step in its checklist, just above another one (or to the end). */
    moveItem(id: string, beforeId: string | null) {
      const item = get().items.find((i) => i.id === id);
      if (!item) return;
      const others = get().items.filter(
        (i) => i.card_id === item.card_id && i.parent_id === item.parent_id && i.id !== id,
      );
      const index = beforeId ? others.findIndex((i) => i.id === beforeId) : -1;
      let position: number;
      if (index === -1) {
        position = nextPosition(others);
      } else {
        const after = others[index].position;
        const before = index > 0 ? others[index - 1].position : after - 1;
        position = (before + after) / 2;
      }
      save(
        (d) => ({
          ...d,
          items: d.items
            .map((i) => (i.id === id ? { ...i, position } : i))
            .sort(byPosition),
        }),
        () => supabase.from("checklist_items").update({ position }).eq("id", id),
      );
    },

    async deleteItem(id: string) {
      const itemIds = new Set([
        id,
        ...get()
          .items.filter((i) => i.parent_id === id)
          .map((i) => i.id),
      ]);
      await removePhotoFiles(photoPathsForItems(itemIds));
      save(
        (d) => ({
          ...d,
          items: d.items.filter((i) => !itemIds.has(i.id)),
          photos: d.photos.filter((p) => !itemIds.has(p.item_id!)),
          attachments: d.attachments.filter((a) => !itemIds.has(a.item_id!)),
        }),
        () => supabase.from("checklist_items").delete().eq("id", id),
      );
    },

    // ---------- Inbox ----------
    addInbox(title: string, note = "", url: string | null = null, source: InboxItem["source"] = "app") {
      const item: InboxItem = {
        id: crypto.randomUUID(),
        title: title.trim(),
        note: note.trim(),
        url: url && /^https?:\/\//i.test(url.trim()) ? url.trim() : null,
        source,
        sent_by: get().mine.user_id || null,
        created_at: new Date().toISOString(),
      };
      save(
        (d) => ({ ...d, inbox: [item, ...d.inbox] }),
        () =>
          supabase
            .from("inbox_items")
            .insert({ id: item.id, title: item.title, note: item.note, url: item.url, source }),
      );
      return item.id;
    },

    updateInbox(id: string, patch: Partial<Pick<InboxItem, "title" | "note">>) {
      save(
        (d) => ({ ...d, inbox: d.inbox.map((i) => (i.id === id ? { ...i, ...patch } : i)) }),
        () => supabase.from("inbox_items").update(patch).eq("id", id),
      );
    },

    /** Files an Inbox item into a project as a new step (its link and note go in the step's details). */
    inboxToStep(id: string, cardId: string) {
      const item = get().inbox.find((i) => i.id === id);
      if (!item) return null;
      const details = [item.note.trim(), item.url ?? ""].filter(Boolean).join("\n\n");
      const stepId = actions.createItem(cardId, null, item.title, false, details);
      actions.tossInbox(id);
      return stepId;
    },

    /** Puts a tossed or filed Inbox item back exactly as it was (for Undo). */
    restoreInbox(item: InboxItem) {
      save(
        (d) => ({ ...d, inbox: [item, ...d.inbox.filter((i) => i.id !== item.id)].sort((a, b) => b.created_at.localeCompare(a.created_at)) }),
        () => supabase.from("inbox_items").insert(item),
      );
    },

    tossInbox(id: string) {
      save(
        (d) => ({ ...d, inbox: d.inbox.filter((i) => i.id !== id) }),
        () => supabase.from("inbox_items").delete().eq("id", id),
      );
    },

    /** Turns an Inbox item into a Projects card (Up Next or Someday) and clears it. */
    inboxToCard(id: string, status: "todo" | "someday", folderId: string | null = null) {
      const item = get().inbox.find((i) => i.id === id);
      if (!item) return null;
      const cardId = actions.createCard(item.title, status, folderId, null);
      const notes = [item.note.trim(), item.url ?? ""].filter(Boolean).join("\n\n");
      if (notes) actions.updateCard(cardId, { notes });
      actions.tossInbox(id);
      return cardId;
    },

    /** Your private capture key, for the iPhone Shortcut and the Brave bookmark. */
    async captureKey(reset = false) {
      const { data, error } = await supabase.rpc(reset ? "reset_capture_token" : "capture_token");
      if (error) console.error(error);
      return (data as string | null) ?? null;
    },

    // ---------- Expenses ----------
    /** Adds an expense; a receipt photo is shrunk and uploaded first. */
    async createExpense(
      fields: Pick<Expense, "card_id" | "store" | "amount" | "spent_on" | "category" | "paid_by" | "note"> & { budget_category?: string | null; business?: boolean; business_name?: string | null; todo_id?: string },
      receipt?: File | null,
    ) {
      let receipt_path: string | null = null;
      if (receipt) {
        const blob = await shrinkImage(receipt);
        const path = `receipts/${crypto.randomUUID()}.jpg`;
        const upload = await supabase.storage.from("photos").upload(path, blob, { contentType: "image/jpeg" });
        if (upload.error) {
          console.error(upload.error);
          notify("The receipt photo didn't upload. The expense was saved without it.", "err");
        } else receipt_path = path;
      }
      const expense: Expense = {
        id: crypto.randomUUID(),
        ...fields,
        receipt_path,
        created_at: new Date().toISOString(),
      };
      await save(
        (d) => ({ ...d, expenses: [expense, ...d.expenses] }),
        () => supabase.from("expenses").insert(expense),
      );
      return expense.id;
    },

    updateExpense(
      id: string,
      patch: Partial<Pick<Expense, "card_id" | "store" | "amount" | "spent_on" | "category" | "paid_by" | "note" | "budget_category" | "business" | "business_name">>,
    ) {
      save(
        (d) => ({ ...d, expenses: d.expenses.map((e) => (e.id === id ? { ...e, ...patch } : e)) }),
        () => supabase.from("expenses").update(patch).eq("id", id),
      );
    },

    /** Adds or replaces the receipt photo on an expense already saved. */
    async setExpenseReceipt(id: string, receipt: File) {
      const old = get().expenses.find((e) => e.id === id)?.receipt_path ?? null;
      const blob = await shrinkImage(receipt);
      const path = `receipts/${crypto.randomUUID()}.jpg`;
      const upload = await supabase.storage.from("photos").upload(path, blob, { contentType: "image/jpeg" });
      if (upload.error) {
        console.error(upload.error);
        alert("The receipt photo didn't upload. Try again.");
        return;
      }
      // Only drop the old photo once the expense really points at the new one (it could have been
      // deleted meanwhile, which updates no rows); otherwise clean up the new upload instead.
      const ok = await save(
        (d) => ({ ...d, expenses: d.expenses.map((e) => (e.id === id ? { ...e, receipt_path: path } : e)) }),
        async () => {
          const res = await supabase.from("expenses").update({ receipt_path: path }).eq("id", id).select("id");
          return { error: res.error ?? (res.data?.length ? null : new Error("That expense was deleted.")) };
        },
      );
      if (!ok) {
        await removePhotoFiles([path]);
        return;
      }
      if (old && old !== path) await removePhotoFiles([old]);
    },

    /** When (like Things): a day for Today, This Evening, or Someday (which clears the day and
     *  moves it to Backlog). A Backlog card that gets a day moves to Up Next. */
    setWhen(id: string, when: { date: string | null; evening?: boolean } | "someday") {
      const card = get().cards.find((c) => c.id === id);
      if (!card) return;
      const change: Partial<Card> =
        when === "someday"
          ? { when_on: null, when_evening: false, status: "someday" }
          : { when_on: when.date, when_evening: !!when.date && !!when.evening };
      if (when !== "someday" && when.date && card.status === "someday") change.status = "todo";
      if (change.status && change.status !== card.status) {
        change.position = nextPosition(get().cards.filter((c) => c.status === change.status && !c.archived_at));
      }
      save(
        (d) => ({ ...d, cards: d.cards.map((c) => (c.id === id ? { ...c, ...change } : c)) }),
        () => supabase.from("cards").update(change).eq("id", id),
      );
    },

    /** Undo for setWhen: puts back the exact day, column and spot in one save. */
    restoreWhen(id: string, before: Pick<Card, "status" | "position"> & { when_on: string | null; when_evening: boolean; completed_at?: string | null }) {
      save(
        (d) => ({ ...d, cards: d.cards.map((c) => (c.id === id ? { ...c, ...before } : c)) }),
        () => supabase.from("cards").update(before).eq("id", id),
      );
    },

    async deleteExpense(id: string) {
      const expense = get().expenses.find((e) => e.id === id);
      if (expense?.receipt_path) await removePhotoFiles([expense.receipt_path]);
      save(
        (d) => ({ ...d, expenses: d.expenses.filter((e) => e.id !== id) }),
        () => supabase.from("expenses").delete().eq("id", id),
      );
    },

    // ---------- Home Info ----------
    createHomeInfo(fields: Pick<HomeInfo, "name" | "category" | "fields" | "notes">) {
      const info: HomeInfo = {
        id: crypto.randomUUID(),
        ...fields,
        name: fields.name.trim(),
        photo_path: null,
        position: nextPosition(get().homeInfo),
        created_at: new Date().toISOString(),
      };
      // Waits for the save, so a link made right after (to a project or an item) can't beat it.
      return save(
        (d) => ({ ...d, homeInfo: [...d.homeInfo, info] }),
        () => supabase.from("home_info").insert(info),
      ).then((ok) => (ok ? info.id : null));
    },

    updateHomeInfo(id: string, patch: Partial<Pick<HomeInfo, "name" | "category" | "fields" | "notes">>) {
      save(
        (d) => ({ ...d, homeInfo: d.homeInfo.map((h) => (h.id === id ? { ...h, ...patch } : h)) }),
        () => supabase.from("home_info").update(patch).eq("id", id),
      );
    },

    async deleteHomeInfo(id: string) {
      const info = get().homeInfo.find((h) => h.id === id);
      const ok = await save(
        (d) => ({
          ...d,
          homeInfo: d.homeInfo.filter((h) => h.id !== id),
          cardHomeInfo: d.cardHomeInfo.filter((l) => l.home_info_id !== id),
          maintenance: d.maintenance.map((m) => (m.home_info_id === id ? { ...m, home_info_id: null } : m)),
        }),
        () => supabase.from("home_info").delete().eq("id", id),
      );
      // The photo goes only once the card is really gone.
      if (ok && info?.photo_path) await removePhotoFiles([info.photo_path]);
    },

    /** The data-plate photo: shrunk to 1600px, saved under home-info/, the old one removed. */
    async setHomeInfoPhoto(id: string, file: File | null) {
      const old = get().homeInfo.find((h) => h.id === id)?.photo_path ?? null;
      let photo_path: string | null = null;
      if (file) {
        const blob = await shrinkImage(file);
        const path = `home-info/${crypto.randomUUID()}.jpg`;
        const upload = await supabase.storage.from("photos").upload(path, blob, { contentType: "image/jpeg" });
        if (upload.error) {
          console.error(upload.error);
          alert("The photo didn't upload. Try again.");
          return;
        }
        photo_path = path;
      }
      const ok = await save(
        (d) => ({ ...d, homeInfo: d.homeInfo.map((h) => (h.id === id ? { ...h, photo_path } : h)) }),
        () => supabase.from("home_info").update({ photo_path }).eq("id", id),
      );
      if (ok && old) await removePhotoFiles([old]);
    },

    linkHomeInfo(cardId: string, homeInfoId: string) {
      if (get().cardHomeInfo.some((l) => l.card_id === cardId && l.home_info_id === homeInfoId)) return;
      const link = { card_id: cardId, home_info_id: homeInfoId };
      save(
        (d) => ({ ...d, cardHomeInfo: [...d.cardHomeInfo, link] }),
        () => supabase.from("card_home_info").insert(link),
      );
    },

    unlinkHomeInfo(cardId: string, homeInfoId: string) {
      save(
        (d) => ({ ...d, cardHomeInfo: d.cardHomeInfo.filter((l) => !(l.card_id === cardId && l.home_info_id === homeInfoId)) }),
        () => supabase.from("card_home_info").delete().eq("card_id", cardId).eq("home_info_id", homeInfoId),
      );
    },

    // ---------- Shopping list ----------
    /** `itemId`: the step it's for (only once step_links_and_buys is applied). */
    createShoppingItem(cardId: string, fields: Pick<ShoppingItem, "title" | "link" | "price">, itemId?: string) {
      const item: ShoppingItem = {
        id: crypto.randomUUID(),
        card_id: cardId,
        title: fields.title.trim(),
        link: fields.link,
        price: fields.price,
        bought: false,
        position: nextPosition(get().shopping.filter((i) => i.card_id === cardId)),
        ...(itemId ? { item_id: itemId } : {}),
      };
      save(
        (d) => ({ ...d, shopping: [...d.shopping, item] }),
        () => supabase.from("shopping_items").insert(item),
      );
    },

    updateShoppingItem(id: string, patch: Partial<Pick<ShoppingItem, "title" | "link" | "price" | "bought">>) {
      save(
        (d) => ({ ...d, shopping: d.shopping.map((i) => (i.id === id ? { ...i, ...patch } : i)) }),
        () => supabase.from("shopping_items").update(patch).eq("id", id),
      );
    },

    deleteShoppingItem(id: string) {
      save(
        (d) => ({ ...d, shopping: d.shopping.filter((i) => i.id !== id) }),
        () => supabase.from("shopping_items").delete().eq("id", id),
      );
    },

    // ---------- Card links ----------
    addCardLink(fromId: string, toId: string, reason: CardLinkReason) {
      const link: CardLink = { id: crypto.randomUUID(), from_card: fromId, to_card: toId, reason };
      save(
        (d) => ({ ...d, cardLinks: [...d.cardLinks, link] }),
        () => supabase.from("card_links").insert(link),
      );
    },

    /** A reminder notification at `at` (an ISO time) on a project, step or to-do, or none. */
    setReminder(table: "cards" | "checklist_items" | "todos", id: string, at: string | null) {
      const change = { remind_at: at, reminded_at: null };
      save(
        (d) =>
          table === "cards"
            ? { ...d, cards: d.cards.map((c) => (c.id === id ? { ...c, remind_at: at } : c)) }
            : table === "todos"
              ? { ...d, todos: d.todos.map((t) => (t.id === id ? { ...t, remind_at: at } : t)) }
              : { ...d, items: d.items.map((i) => (i.id === id ? { ...i, remind_at: at } : i)) },
        () => supabase.from(table).update(change).eq("id", id),
      );
    },

    // ---------- To-dos in an Area (like Things) ----------
    createTodo(folderId: string, title: string, extra: { notes?: string; when_on?: string | null } = {}) {
      const todo: Todo = {
        id: crypto.randomUUID(),
        folder_id: folderId,
        title: title.trim(),
        notes: extra.notes ?? "",
        done: false,
        completed_at: null,
        when_on: extra.when_on ?? null,
        position: nextPosition(get().todos.filter((t) => t.folder_id === folderId)),
      };
      const { id, folder_id, title: t, position, notes, when_on } = todo;
      save(
        (d) => ({ ...d, todos: [...d.todos, todo] }),
        () => supabase.from("todos").insert({ id, folder_id, title: t, position, notes, when_on }),
      );
      return todo.id;
    },

    updateTodo(
      id: string,
      patch: Partial<Pick<Todo, "title" | "notes" | "done" | "when_on" | "when_evening" | "someday" | "folder_id" | "repeat_count" | "repeat_unit">>,
    ) {
      const change: Partial<Todo> = { ...patch };
      if (patch.done !== undefined) change.completed_at = patch.done ? new Date().toISOString() : null;
      const before = get().todos.find((t) => t.id === id);
      // Undoing a check-off takes back the next one it made (if it's still untouched).
      if (patch.done === false && repeatNext.has(id)) {
        const nid = repeatNext.get(id)!;
        repeatNext.delete(id);
        const n = get().todos.find((t) => t.id === nid);
        if (n && !n.done) void actions.deleteTodo(nid);
      }
      save(
        (d) => ({ ...d, todos: d.todos.map((t) => (t.id === id ? { ...t, ...change } : t)) }),
        () => supabase.from("todos").update(change).eq("id", id),
      );
      // A repeating to-do checked off makes the next one, on the next day it's due
      // (comments_templates_filters migration). Returns its id so Undo can take it back off.
      if (patch.done && before && !before.done && before.repeat_count && before.repeat_unit) {
        const next = addInterval(before.when_on ?? todayISO(), before.repeat_count, before.repeat_unit);
        const nid = actions.createTodo(before.folder_id, before.title, { notes: before.notes, when_on: next });
        actions.updateTodo(nid, { repeat_count: before.repeat_count, repeat_unit: before.repeat_unit });
        repeatNext.set(id, nid);
        return nid;
      }
      return null;
    },

    /** Puts an Area to-do before `beforeId` (or last) in its Area's list (shown in position order). */
    placeTodo(id: string, beforeId: string | null, list: Todo[]) {
      const moves = placeMoves(id, beforeId, list);
      const byId = new Map(moves.map((m) => [m.id, m.position]));
      save(
        (d) => ({ ...d, todos: d.todos.map((t) => (byId.has(t.id) ? { ...t, position: byId.get(t.id)! } : t)).sort(byPosition) }),
        () =>
          Promise.all(moves.map((m) => supabase.from("todos").update({ position: m.position }).eq("id", m.id))).then(
            (r) => r.find((x) => x.error) ?? r[0],
          ),
      );
    },

    async deleteTodo(id: string) {
      // Its photos and files go with it (the rows by cascade, the files here).
      const d0 = get();
      const paths = [...d0.photos.filter((p) => p.todo_id === id), ...d0.attachments.filter((a) => a.todo_id === id)].map((x) => x.path);
      if (paths.length) await removePhotoFiles(paths);
      save(
        (d) => ({
          ...d,
          todos: d.todos.filter((t) => t.id !== id),
          todoItems: d.todoItems.filter((i) => i.todo_id !== id),
          todoBuys: d.todoBuys.filter((b) => b.todo_id !== id),
          photos: d.photos.filter((p) => p.todo_id !== id),
          attachments: d.attachments.filter((a) => a.todo_id !== id),
        }),
        () => supabase.from("todos").delete().eq("id", id),
      );
    },

    // ---------- A to-do's sub-tasks and things to buy (todo_extras migration) ----------
    createTodoItem(todoId: string, title: string) {
      const item: TodoItem = {
        id: crypto.randomUUID(),
        todo_id: todoId,
        title: title.trim(),
        done: false,
        position: nextPosition(get().todoItems.filter((i) => i.todo_id === todoId)),
      };
      save(
        (d) => ({ ...d, todoItems: [...d.todoItems, item] }),
        () => supabase.from("todo_items").insert(item),
      );
    },

    updateTodoItem(id: string, patch: Partial<Pick<TodoItem, "title" | "done">>) {
      save(
        (d) => ({ ...d, todoItems: d.todoItems.map((i) => (i.id === id ? { ...i, ...patch } : i)) }),
        () => supabase.from("todo_items").update(patch).eq("id", id),
      );
    },

    deleteTodoItem(id: string) {
      save(
        (d) => ({ ...d, todoItems: d.todoItems.filter((i) => i.id !== id) }),
        () => supabase.from("todo_items").delete().eq("id", id),
      );
    },

    createTodoBuy(todoId: string, fields: Pick<TodoBuy, "title" | "price" | "link">) {
      const buy: TodoBuy = {
        id: crypto.randomUUID(),
        todo_id: todoId,
        ...fields,
        bought: false,
        position: nextPosition(get().todoBuys.filter((b) => b.todo_id === todoId)),
      };
      save(
        (d) => ({ ...d, todoBuys: [...d.todoBuys, buy] }),
        () => supabase.from("todo_buys").insert(buy),
      );
    },

    updateTodoBuy(id: string, patch: Partial<Pick<TodoBuy, "title" | "price" | "link" | "bought">>) {
      save(
        (d) => ({ ...d, todoBuys: d.todoBuys.map((b) => (b.id === id ? { ...b, ...patch } : b)) }),
        () => supabase.from("todo_buys").update(patch).eq("id", id),
      );
    },

    deleteTodoBuy(id: string) {
      save(
        (d) => ({ ...d, todoBuys: d.todoBuys.filter((b) => b.id !== id) }),
        () => supabase.from("todo_buys").delete().eq("id", id),
      );
    },

    // ---------- Categories (like Things' tags) ----------
    createCategory(name: string) {
      const category: Category = { id: crypto.randomUUID(), name: name.trim(), position: nextPosition(get().categories) };
      save(
        (d) => ({ ...d, categories: [...d.categories, category] }),
        () => supabase.from("categories").insert(category),
      );
      return category.id;
    },

    renameCategory(id: string, name: string) {
      save(
        (d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, name: name.trim() } : c)) }),
        () => supabase.from("categories").update({ name: name.trim() }).eq("id", id),
      );
    },

    deleteCategory(id: string) {
      save(
        (d) => ({
          ...d,
          categories: d.categories.filter((c) => c.id !== id),
          cardCategories: d.cardCategories.filter((cc) => cc.category_id !== id),
        }),
        () => supabase.from("categories").delete().eq("id", id),
      );
    },

    /** Gives every one of these projects the category, or takes it off them all. */
    setCardsCategory(cardIds: string[], categoryId: string, on: boolean) {
      const have = new Set(get().cardCategories.filter((cc) => cc.category_id === categoryId).map((cc) => cc.card_id));
      if (on) {
        const rows = cardIds.filter((id) => !have.has(id)).map((card_id) => ({ card_id, category_id: categoryId }));
        if (!rows.length) return;
        save(
          (d) => ({ ...d, cardCategories: [...d.cardCategories, ...rows] }),
          // Ignore a row that's already there (a double tap, or the other phone just did it).
          () => supabase.from("card_categories").upsert(rows, { onConflict: "card_id,category_id", ignoreDuplicates: true }),
        );
      } else {
        const ids = cardIds.filter((id) => have.has(id));
        if (!ids.length) return;
        save(
          (d) => ({ ...d, cardCategories: d.cardCategories.filter((cc) => !(cc.category_id === categoryId && ids.includes(cc.card_id))) }),
          () => supabase.from("card_categories").delete().eq("category_id", categoryId).in("card_id", ids),
        );
      }
    },

    removeCardLink(id: string) {
      save(
        (d) => ({ ...d, cardLinks: d.cardLinks.filter((l) => l.id !== id) }),
        () => supabase.from("card_links").delete().eq("id", id),
      );
    },

    // ---------- Photos ----------
    /** Shrinks the photo, uploads it, and adds it to a card or a step. */
    async addPhoto(owner: PhotoOwner, file: File) {
      const blob = await shrinkImage(file);
      const path = `${ownerFolder(owner)}/${crypto.randomUUID()}.jpg`;
      const upload = await supabase.storage
        .from("photos")
        .upload(path, blob, { contentType: "image/jpeg" });
      if (upload.error) {
        console.error(upload.error);
        alert("That photo didn't upload. Check your connection and try again.");
        return;
      }
      const photo: Photo = {
        id: crypto.randomUUID(),
        ...ownerColumns(owner),
        path,
        created_at: new Date().toISOString(),
      };
      await save(
        (d) => ({ ...d, photos: [...d.photos, photo] }),
        () => supabase.from("photos").insert(photo),
      );
    },

    async deletePhoto(photo: Photo) {
      await removePhotoFiles([photo.path]);
      save(
        (d) => ({ ...d, photos: d.photos.filter((p) => p.id !== photo.id) }),
        () => supabase.from("photos").delete().eq("id", photo.id),
      );
    },

    // ---------- Files ----------
    /** Uploads a file as-is (up to 25 MB) and adds it to a card or a step. Returns an
     * error message to show, or null when it worked. */
    async addFile(owner: PhotoOwner, file: File): Promise<string | null> {
      const mime = fileMime(file);
      if (!mime) return `"${file.name}" isn't a file type Tagged can keep. Try a PDF, Office, text, or image file.`;
      if (file.size > MAX_FILE_BYTES) return `"${file.name}" is ${fileSize(file.size)}. Files can be up to 25 MB.`;
      const folder = ownerFolder(owner);
      const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
      const path = `files/${folder}/${crypto.randomUUID()}${ext ? `.${ext}` : ""}`;
      const upload = await supabase.storage.from("photos").upload(path, file, { contentType: mime });
      if (upload.error) {
        console.error(upload.error);
        return "That file didn't upload. Check your connection and try again.";
      }
      const row = {
        id: crypto.randomUUID(),
        ...ownerColumns(owner),
        path,
        name: file.name.slice(0, 255),
        size: file.size,
        mime,
      };
      const { data: session } = await supabase.auth.getSession();
      const me = session.session?.user.id;
      const attachment: Attachment = {
        ...row,
        added_by_person: me ? personForUser(me) : null,
        created_at: new Date().toISOString(),
      };
      const ok = await save(
        (d) => ({ ...d, attachments: [...d.attachments, attachment] }),
        () => supabase.from("attachments").insert(row),
      );
      if (!ok) await removePhotoFiles([path]);
      return null;
    },

    async deleteFile(file: Attachment) {
      await removePhotoFiles([file.path]);
      save(
        (d) => ({ ...d, attachments: d.attachments.filter((a) => a.id !== file.id) }),
        () => supabase.from("attachments").delete().eq("id", file.id),
      );
    },

    // ---------- Home Maintenance ----------
    createMaintenance(fields: Omit<MaintenanceItem, "id">) {
      const item: MaintenanceItem = { id: crypto.randomUUID(), ...fields };
      // Leave last_done_by out when it's empty (the column's default), so adding an item
      // doesn't depend on it.
      const { last_done_by, ...row } = item;
      save(
        (d) => ({ ...d, maintenance: sortByDue([...d.maintenance, item]) }),
        () => supabase.from("maintenance_items").insert(last_done_by ? item : row),
      );
    },

    updateMaintenance(id: string, patch: Partial<Omit<MaintenanceItem, "id">>) {
      save(
        (d) => ({
          ...d,
          maintenance: sortByDue(
            d.maintenance.map((m) => (m.id === id ? { ...m, ...patch } : m)),
          ),
        }),
        () => supabase.from("maintenance_items").update(patch).eq("id", id),
      );
    },

    deleteMaintenance(id: string) {
      save(
        (d) => ({ ...d, maintenance: d.maintenance.filter((m) => m.id !== id) }),
        () => supabase.from("maintenance_items").delete().eq("id", id),
      );
    },

    /** Record today as last done (and who did it) and roll next due forward.
     *  Returns an undo function that puts the old dates and person back exactly. */
    completeMaintenance(id: string) {
      const item = get().maintenance.find((m) => m.id === id);
      if (!item) return () => {};
      const today = todayISO();
      const before = { last_done: item.last_done, next_due: item.next_due, last_done_by: item.last_done_by ?? null };
      actions.updateMaintenance(id, {
        last_done: today,
        next_due: addInterval(today, item.interval_count, item.interval_unit),
        last_done_by: get().mine.user_id || null,
      });
      return () => actions.updateMaintenance(id, before);
    },

    // ---------- Chores ----------
    createChore(fields: Omit<Chore, "id" | "position">) {
      const chore: Chore = { id: crypto.randomUUID(), position: nextPosition(get().chores), ...fields };
      save(
        (d) => ({ ...d, chores: [...d.chores, chore] }),
        () => supabase.from("chores").insert(chore),
      );
    },

    updateChore(id: string, patch: Partial<Omit<Chore, "id">>) {
      save(
        (d) => ({ ...d, chores: d.chores.map((c) => (c.id === id ? { ...c, ...patch } : c)) }),
        () => supabase.from("chores").update(patch).eq("id", id),
      );
    },

    /** Puts a chore before `beforeId` (or last) among the chores shown (in position order). */
    placeChore(id: string, beforeId: string | null, list: Chore[]) {
      const moves = placeMoves(id, beforeId, list);
      const byId = new Map(moves.map((m) => [m.id, m.position]));
      save(
        (d) => ({ ...d, chores: d.chores.map((c) => (byId.has(c.id) ? { ...c, position: byId.get(c.id)! } : c)).sort(byPosition) }),
        () =>
          Promise.all(moves.map((m) => supabase.from("chores").update({ position: m.position }).eq("id", m.id))).then(
            (r) => r.find((x) => x.error) ?? r[0],
          ),
      );
    },

    deleteChore(id: string) {
      save(
        (d) => ({
          ...d,
          chores: d.chores.filter((c) => c.id !== id),
          choreChecks: d.choreChecks.filter((k) => k.chore_id !== id),
        }),
        () => supabase.from("chores").delete().eq("id", id),
      );
    },

    /** Check a chore off (or back on) for one date. Returns an undo function. */
    toggleChoreCheck(choreId: string, day: string) {
      const existing = get().choreChecks.find((k) => k.chore_id === choreId && k.done_on === day);
      if (existing) {
        save(
          (d) => ({ ...d, choreChecks: d.choreChecks.filter((k) => k.id !== existing.id) }),
          () => supabase.from("chore_checks").delete().eq("id", existing.id),
        );
        return () => {
          save(
            (d) => ({ ...d, choreChecks: [...d.choreChecks, existing] }),
            () => supabase.from("chore_checks").insert({ id: existing.id, chore_id: choreId, done_on: day }),
          );
        };
      }
      const check: ChoreCheck = {
        id: crypto.randomUUID(),
        chore_id: choreId,
        done_on: day,
        done_by: get().mine.user_id || null,
      };
      save(
        (d) => ({ ...d, choreChecks: [...d.choreChecks, check] }),
        () => supabase.from("chore_checks").insert({ id: check.id, chore_id: choreId, done_on: day }),
      );
      return () => {
        save(
          (d) => ({ ...d, choreChecks: d.choreChecks.filter((k) => k.id !== check.id) }),
          () => supabase.from("chore_checks").delete().eq("id", check.id),
        );
      };
    },

    // ---------- Vehicles ----------
    createVehicle(name: string) {
      const vehicle: Vehicle = {
        id: crypto.randomUUID(),
        name: name.trim(),
        position: nextPosition(get().vehicles),
      };
      save(
        (d) => ({ ...d, vehicles: [...d.vehicles, vehicle] }),
        () => supabase.from("vehicles").insert(vehicle),
      );
      return vehicle.id;
    },

    renameVehicle(id: string, name: string) {
      save(
        (d) => ({
          ...d,
          vehicles: d.vehicles.map((v) => (v.id === id ? { ...v, name } : v)),
        }),
        () => supabase.from("vehicles").update({ name }).eq("id", id),
      );
    },

    /** Its maintenance items stay, just without that vehicle. */
    deleteVehicle(id: string) {
      save(
        (d) => ({
          ...d,
          vehicles: d.vehicles.filter((v) => v.id !== id),
          maintenance: d.maintenance.map((m) =>
            m.vehicle_ids.includes(id)
              ? { ...m, vehicle_ids: m.vehicle_ids.filter((v) => v !== id) }
              : m,
          ),
        }),
        () => supabase.from("vehicles").delete().eq("id", id),
      );
    },

    // ---------- Pets ----------
    createPet(name: string) {
      const pet: Pet = {
        id: crypto.randomUUID(),
        name: name.trim(),
        position: nextPosition(get().pets),
      };
      save(
        (d) => ({ ...d, pets: [...d.pets, pet] }),
        () => supabase.from("pets").insert(pet),
      );
      return pet.id;
    },

    renamePet(id: string, name: string) {
      save(
        (d) => ({
          ...d,
          pets: d.pets.map((p) => (p.id === id ? { ...p, name } : p)),
        }),
        () => supabase.from("pets").update({ name }).eq("id", id),
      );
    },

    /** Its maintenance items stay, just without that pet. */
    deletePet(id: string) {
      save(
        (d) => ({
          ...d,
          pets: d.pets.filter((p) => p.id !== id),
          maintenance: d.maintenance.map((m) =>
            m.pet_ids.includes(id) ? { ...m, pet_ids: m.pet_ids.filter((p) => p !== id) } : m,
          ),
        }),
        () => supabase.from("pets").delete().eq("id", id),
      );
    },

    // ---------- Shared settings ----------
    setAutoArchiveDays(days: number) {
      save(
        (d) => ({ ...d, settings: { ...d.settings, auto_archive_days: days } }),
        () =>
          supabase
            .from("app_settings")
            .update({ auto_archive_days: days })
            .eq("id", true),
      );
    },

    /** The shared Calendar tab switch (Settings → Calendar). */
    setShowCalendar(show: boolean) {
      save(
        (d) => ({ ...d, settings: { ...d.settings, show_calendar: show } }),
        () => supabase.from("app_settings").update({ show_calendar: show }).eq("id", true),
      );
    },

    // ---------- Personal look (saved to your own account) ----------

    /** Saves one person's look fields, creating their row the first time. */
    saveLook(patch: Partial<Omit<UserSettings, "user_id">>) {
      const mine = { ...get().mine, ...patch };
      return save(
        (d) => ({
          ...d,
          mine,
          userSettings: [...d.userSettings.filter((l) => l.user_id !== mine.user_id), mine],
        }),
        // The glow is saved on its own (setGlow), so a missing glow column can never
        // stop the other look settings from saving.
        () => {
          const row: Partial<UserSettings> = { ...mine };
          delete row.glow;
          // The menu layout is saved on its own (setMenuLayout), for the same reason.
          delete row.menu_layout;
          // So are the notification settings (setNotify).
          delete row.notify_enabled;
          delete row.notify_hour;
          return supabase.from("user_settings").upsert(row);
        },
      );
    },

    /** The daily "due today" alert (Settings → Notifications), just for you. Saved on its own so
     * a missing column never stops the other look settings from saving. */
    setNotify(patch: Pick<UserSettings, "notify_enabled" | "notify_hour">) {
      const mine = { ...get().mine, ...patch };
      return save(
        (d) => ({ ...d, mine, userSettings: [...d.userSettings.filter((l) => l.user_id !== mine.user_id), mine] }),
        () => supabase.from("user_settings").update(patch).eq("user_id", mine.user_id),
      );
    },

    /** Your own menu order and hidden items. If the account has no menu_layout column yet
     * (migration not applied), it only lasts until the page reloads. */
    setMenuLayout(menu_layout: MenuLayout | null) {
      const mine = { ...get().mine, menu_layout };
      setData((d) => ({
        ...d,
        mine,
        userSettings: [...d.userSettings.filter((l) => l.user_id !== mine.user_id), mine],
      }));
      if (!mine.user_id) return;
      void (async () => {
        const { error } = await supabase.from("user_settings").upsert({ user_id: mine.user_id, menu_layout });
        if (error) console.warn("Menu layout not saved", error.message);
      })();
    },

    /** Settings → Look → Board landscapes: the same blurred landscape behind every board, all at
     * once (just for you). null is "None (plain)": any landscape this put behind a board goes;
     * your own photos and plain colors stay. */
    setLookTheme(theme: string | null) {
      const t = LOOK_THEMES.find((x) => x.value === theme);
      if (!t) {
        // No theme: back to the plain look. Any landscape a theme put behind a board goes too;
        // your own photos and plain colors stay.
        const scenes = new Set(LOOK_THEMES.map((x) => `gradient:${x.scene}`));
        const plain: Partial<UserSettings> = { look_theme: null };
        for (const b of BOARDS) {
          const key = `${b}_background` as const;
          if (scenes.has(get().mine[key] ?? "")) plain[key] = null;
        }
        actions.saveLook(plain);
        return;
      }
      const scene = `gradient:${t.scene}`;
      // Photos this replaces aren't needed anymore, unless the other person still uses one.
      const oldPhotos = BOARDS.map((b) => get().mine[`${b}_background`]).filter((v) => backgroundPhoto(v));
      void actions.saveLook({
        look_theme: t.value,
        projects_background: scene,
        maintenance_background: scene,
        calendar_background: scene,
        work_background: scene,
      }).then((saved) => {
        if (!saved) return;
        const unused = oldPhotos.filter((v) => !get().userSettings.some((l) => BOARDS.some((b) => l[`${b}_background`] === v)));
        removePhotoFiles([...new Set(unused.map((v) => backgroundPhoto(v)!))]);
      });
    },

    /** Blur your own photo backgrounds (Settings → Backgrounds). Just for you. */
    setPhotoBlur(photo_blur: boolean) {
      actions.saveLook({ photo_blur });
    },

    /** A color, a photo already uploaded, or null for the plain background. Just for you. */
    setBoardBackground(board: Board, value: BoardBackground) {
      const column = `${board}_background` as const;
      const old = get().mine[column];
      actions.saveLook({ [column]: value }).then((saved) => {
        // The old photo isn't needed anymore, unless another page (yours or the other
        // person's) still uses it.
        const path = backgroundPhoto(old);
        const stillUsed = get().userSettings.some((l) => BOARDS.some((b) => l[`${b}_background`] === old));
        if (saved && path && old !== value && !stillUsed) removePhotoFiles([path]);
      });
    },

    /** Shrinks the photo, uploads it, and makes it the board's background. */
    async uploadBoardBackground(board: Board, file: File) {
      const blob = await shrinkImage(file, 2048, 0.7);
      const path = `backgrounds/${crypto.randomUUID()}.jpg`;
      const upload = await supabase.storage
        .from("photos")
        .upload(path, blob, { contentType: "image/jpeg" });
      if (upload.error) {
        console.error(upload.error);
        alert("That photo didn't upload. Check your connection and try again.");
        return;
      }
      actions.setBoardBackground(board, `photo:${path}`);
    },

    // ---------- Calendar ----------
    createLinkedCalendar(fields: Omit<LinkedCalendar, "id" | "enabled">) {
      const cal: LinkedCalendar = { id: crypto.randomUUID(), enabled: true, ...fields };
      save(
        (d) => ({ ...d, linkedCalendars: [...d.linkedCalendars, cal] }),
        () => supabase.from("linked_calendars").insert(cal),
      );
    },

    updateLinkedCalendar(id: string, patch: Partial<Omit<LinkedCalendar, "id">>) {
      save(
        (d) => ({
          ...d,
          linkedCalendars: d.linkedCalendars.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        }),
        () => supabase.from("linked_calendars").update(patch).eq("id", id),
      );
    },

    deleteLinkedCalendar(id: string) {
      save(
        (d) => ({ ...d, linkedCalendars: d.linkedCalendars.filter((c) => c.id !== id) }),
        () => supabase.from("linked_calendars").delete().eq("id", id),
      );
    },

    // ---------- Tagged events ----------
    createEvent(fields: EventFields) {
      const event: TaggedEvent = { id: crypto.randomUUID(), ...taggedEventRow(fields) };
      return save(
        (d) => ({ ...d, events: [...d.events, event] }),
        () => supabase.from("events").insert(event),
      );
    },

    updateEvent(id: string, fields: EventFields) {
      const row = taggedEventRow(fields);
      return save(
        (d) => ({ ...d, events: d.events.map((e) => (e.id === id ? { ...e, ...row } : e)) }),
        () => supabase.from("events").update(row).eq("id", id),
      );
    },

    deleteEvent(id: string) {
      return save(
        (d) => ({ ...d, events: d.events.filter((e) => e.id !== id) }),
        () => supabase.from("events").delete().eq("id", id),
      );
    },

    /** The secret part of the calendar subscription link. */
    async feedToken(reset = false) {
      const { data, error } = await supabase.rpc(
        reset ? "reset_calendar_feed_token" : "calendar_feed_token",
      );
      if (error) console.error(error);
      return (data as string | null) ?? null;
    },

    /** Temporary links for viewing private photos. */
    async photoUrls(paths: string[]) {
      if (!paths.length) return {};
      const { data } = await supabase.storage
        .from("photos")
        .createSignedUrls(paths, 60 * 60);
      const urls: Record<string, string> = {};
      data?.forEach((d) => {
        if (d.path && d.signedUrl) urls[d.path] = d.signedUrl;
      });
      return urls;
    },
  };
  return actions;
}

/** Resize a phone photo to at most 1600px (or `MAX`) on its long side, as a JPEG. */
export async function shrinkImage(file: Blob, MAX = 1600, quality = 0.75): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not read photo"))),
      "image/jpeg",
      quality,
    ),
  );
}

// ---------- Handy selectors ----------

// Lists call these once per row, so each array gets a card_id index the first time it's
// asked (rebuilt only when the array itself changes). Callers get a fresh copy they may sort.
const byCardIndex = new WeakMap<object, Map<string, unknown[]>>();
function forCard<T extends { card_id: string | null }>(rows: T[], cardId: string, keep?: (r: T) => boolean): T[] {
  let index = byCardIndex.get(rows) as Map<string, T[]> | undefined;
  if (!index) {
    index = new Map();
    for (const r of rows) {
      if (!r.card_id) continue;
      const list = index.get(r.card_id);
      if (list) list.push(r);
      else index.set(r.card_id, [r]);
    }
    byCardIndex.set(rows, index as Map<string, unknown[]>);
  }
  const hit = index.get(cardId) ?? [];
  return keep ? hit.filter(keep) : hit.slice();
}

/** A card's steps (not sub-tasks, not headings). */
export function stepsFor(items: Item[], cardId: string) {
  return forCard(items, cardId, (i) => !i.parent_id && !i.is_heading);
}

/** A card's steps and headings together, in checklist order. */
export function checklistFor(items: Item[], cardId: string) {
  return forCard(items, cardId, (i) => !i.parent_id).sort((a, b) => a.position - b.position);
}

export function expensesFor(expenses: Expense[], cardId: string) {
  return forCard(expenses, cardId);
}

export function shoppingFor(shopping: ShoppingItem[], cardId: string) {
  return forCard(shopping, cardId);
}

export function subtasksFor(items: Item[], stepId: string) {
  return items.filter((i) => i.parent_id === stepId);
}

/** Whether a photo or file belongs to `owner` (a card, a step or an Area to-do). */
function ownedBy(x: { card_id: string | null; item_id: string | null; todo_id?: string | null }, owner: PhotoOwner) {
  if ("card_id" in owner) return x.card_id === owner.card_id;
  if ("item_id" in owner) return x.item_id === owner.item_id;
  return x.todo_id === owner.todo_id;
}

/** The storage folder for an owner's photos and files. */
function ownerFolder(owner: PhotoOwner) {
  return "card_id" in owner ? `card-${owner.card_id}` : "item_id" in owner ? owner.item_id : `todo-${owner.todo_id}`;
}

/** The owner columns to save. todo_id is only sent for a to-do, so card and step photos
 *  save the same before the todo_extras migration. */
function ownerColumns(owner: PhotoOwner) {
  return {
    item_id: "item_id" in owner ? owner.item_id : null,
    card_id: "card_id" in owner ? owner.card_id : null,
    ...("todo_id" in owner ? { todo_id: owner.todo_id } : {}),
  };
}

export function photosFor(photos: Photo[], owner: PhotoOwner) {
  return photos.filter((p) => ownedBy(p, owner)).sort((a, b) => a.created_at.localeCompare(b.created_at));
}

function sortByDue(list: MaintenanceItem[]) {
  return [...list].sort((a, b) => a.next_due.localeCompare(b.next_due));
}

export function attachmentsFor(attachments: Attachment[], owner: PhotoOwner) {
  return attachments.filter((a) => ownedBy(a, owner));
}
