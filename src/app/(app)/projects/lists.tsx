"use client";

// The Projects page in the Lists layout: no columns.
// Home shows the lists (Inbox, Today, Upcoming, Anytime, Someday, Logbook, Maintenance,
// Calendar) as cards or rows, then each Area with its projects, folding open and shut.
// Tapping a list, an Area or "All projects" opens that list here; tapping a project opens it.
// The old column board is still there: Settings → Projects layout → Board.
// Which list is showing is kept in the address (?l=, plus ?f= for an Area, ?p= for the
// person and ?g= for All projects' grouping).
import { FilterEditor, FilterIcon, FilterPage, FilterRows, filterHref } from "@/components/project/filter-view";
import { TemplatePicker } from "@/components/project/template-picker";
import { ModeRow } from "@/components/mode-switch";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCardDrag } from "@/lib/use-card-drag";
import { useFinanceReady } from "@/lib/finance";
import { useMealsReady } from "@/lib/meals";
import { MealsToday } from "@/components/meals/today";
import { HabitsToday, useHabitsOn } from "@/components/focus/today";
import { ChoreWho, ChoresToday, useChoresOn } from "@/components/chores-today";
import { HabitIcon } from "@/components/focus/habits";
import { NewAreaSheet } from "@/components/new-area-sheet";
import { Fragment, Suspense, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Scrim } from "@/components/scrim";
import { rememberRecent } from "@/lib/recent";
import { AreaIcon, EmojiSheet } from "@/components/area-icon";
import { INBOX_PANE, MAINT_PANE, STEP_PANE, TODO_PANE, useClosePane, useOpenInPane, useOpenProject, useOpenTodoPane, usePaneIs, usePaneSingle } from "@/lib/in-pane";
import { BoardBackdrop } from "@/components/board-background";
import { ChevronDown, ExternalIcon, PlusIcon, SearchIcon } from "@/components/icons";
import { projectsQuery, rememberProjectsView } from "@/components/back-link";
import { PersonMenu } from "@/components/person-filter";
import { Sheet } from "@/components/sheet";
import { carryToast, useUndoToast } from "@/components/undo-toast";
import {
  AreaChip,
  areaColor,
  Avatar,
  BackPill,
  Dots,
  DueLabel,
  dueBits,
  GroupLabel,
  IosSegmented,
  ListIcon,
  CountSquare,
  Pie,
  RingCheck,
  RowChevron,
  WhoBadge,
  SOURCE,
  } from "@/components/ios";
import { stepsFor, useShowCalendar, useStore } from "@/lib/store";
import {
  byPriorityThenPosition,
  personName,
  priorityRank,
  type Card,
  type Folder,
  type InboxItem,
  type Item,
  type MaintenanceItem,
  type Person,
  type Status,
  type Todo,
} from "@/lib/types";
import { daysFromToday, fromISO, shortDate, toISO, todayISO } from "@/lib/dates";
import { P1, P2, NAME1, NAME2, INITIAL1, INITIAL2, OWNER_ID } from "@/lib/people";
import { toggleFoldedArea, useFoldedAreas } from "@/lib/projects-view";
import { cardDay, isEvening, listBuckets } from "@/lib/lists";
import { CategoriesSheet, CategoryFilter, CategoryGlyph, CategoryLabels } from "@/components/project/categories";
import { AreaTree, spotPatch } from "@/components/area-tree";
import { treeSections } from "@/components/sidebar-tree";
import { DayWhenSheet, TodoWhenSheet, SelectContext, StarGlyph, StepWhenTag, SwipeRow, TODAY_STAR, SwipeWhen, WhenContext, WhenSheet, whenLabel, whenReady } from "@/components/project/when";
import { bestGuesses, domainOf } from "@/lib/inbox";
import { money } from "@/lib/shopping";
import { NewCardSheet } from "./board";
import { useDoubleTap } from "@/lib/double-tap";
import { DeskToolbar } from "@/components/desk-toolbar";
import { BUY_MARK, BuyMark } from "@/components/project/buy-mark";
import { LockGlyph, PrivateMark } from "@/components/project/private-mark";
import { useIsDesktop } from "@/components/card/window";
import { TodoCard } from "@/components/project/todo-card";
import { PopMenu } from "@/components/project/pop-menu";
import { Spending } from "./review";
import { EisenhowerMatrix } from "@/components/project/matrix";
import { ListViewMenus } from "@/components/project/list-view-menus";
import { DetailsContext, ORDER_LISTS, nativeGroup, useListView, type GroupBy, type ListView, type SortBy } from "@/lib/list-view";
import { createClient } from "@/lib/supabase/client";
import { historyLine } from "@/lib/history";
import { historyTimestamp } from "@/lib/dates";
import type { CardActivity } from "@/lib/types";

// Kept for the computer menu, which still imports them from here.
export { Pie } from "@/components/ios";

type ListKey = "home" | "all" | "area" | "inbox" | "today" | "upcoming" | "anytime" | "someday" | "logbook" | "matrix" | "filter" | "review" | "spending";
const LIST_KEYS: ListKey[] = ["home", "all", "area", "inbox", "today", "upcoming", "anytime", "someday", "logbook", "matrix", "filter", "review", "spending"];
type Grouping = "status" | "area" | "due";

const ACTIVE: Status[] = ["doing", "todo", "on_hold"];
const GROUP: Record<"doing" | "todo" | "on_hold", { label: string; tone: string }> = {
  doing: { label: "Doing", tone: "text-accent" },
  todo: { label: "Up next", tone: "text-ink" },
  on_hold: { label: "On hold", tone: "text-muted" },
};

export default function ProjectsLists() {
  return (
    <Suspense>
      <Lists />
    </Suspense>
  );
}

function Lists() {
  const router = useRouter();
  const live = useSearchParams();
  // While a card is open on top (/projects/<id>), keep showing the list it was opened from.
  // (/tagged3-gallery is the local-only preview page with fake data.)
  const path = usePathname();
  const onPage = path === "/projects" || path === "/tagged3-gallery";
  const params = onPage ? live : new URLSearchParams(projectsQuery());
  if (onPage) {
    const keep = new URLSearchParams(params.toString());
    keep.delete("new");
    keep.delete("add");
    rememberProjectsView(keep.toString());
  }
  const { folders, cards: allCards, items, maintenance, inbox, inboxReady, expenses, mine: me, categories, categoriesReady, cardCategories, todos, todosReady, privateReady, actions } = useStore();
  const financeReady = useFinanceReady();
  const mealsReady = useMealsReady();
  const [sheet, setSheet] = useState<"menu" | "capture" | "project" | "area" | null>(null);
  const [whenId, setWhenId] = useState<string | null>(null);
  // On a phone, New Project / New Area from the + type a new line right in the Home list.
  const [adding, setAdding] = useState<InlineAdd | null>(null);
  // The + menu's New Private Project (the private_projects migration): private from the start.
  const [privateNew, setPrivateNew] = useState(false);
  const [picking, setPicking] = useState(false);
  // Inside an Area: the + types a new to-do into the list; the ⋯ can add a project there.
  const [areaAdd, setAreaAdd] = useState<"todo" | "project" | null>(null);
  // The Area ⋯'s Select: picking the Area's projects (the AreaPage turns it off when done).
  const [areaSelect, setAreaSelect] = useState(false);
  // The Area ⋯ → Paste: each line of copied text becomes a project in the Area (like pasting
  // copied items in Things), with Undo.
  const pasteProjects = async (folderId: string) => {
    let text = "";
    try {
      text = (await navigator.clipboard?.readText()) ?? "";
    } catch {
      return showToast("Couldn't read what you copied", () => {});
    }
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*(?:[-•*☐]\s*|\d+[.)]\s+)/, "").trim())
      .filter(Boolean)
      .slice(0, 50);
    if (!lines.length) return showToast("Nothing copied to paste", () => {});
    const ids = lines.map((l) => actions.createCard(l.slice(0, 200), "todo", folderId, null, true));
    showToast(`Pasted ${ids.length} ${ids.length === 1 ? "project" : "projects"}`, () => ids.forEach((id) => actions.deleteCard(id)));
  };
  const [catPick, setCatPick] = useState(false);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+5.5rem)] md:bottom-6 lg:bottom-[68px]");

  const folderId = params.get("f");
  // The computer menu's Area links are plain ?f=<id>, so an Area with no list opens that Area.
  // A search from the computer menu shows its results on Home.
  const view = (params.get("q") ? "home" : LIST_KEYS.find((k) => k === params.get("l")) ?? (folderId ? "area" : "home")) as ListKey;
  // The old Spending list moved into Finance; its address now goes there.
  useEffect(() => {
    if (view === "spending" && financeReady) router.replace("/finance/spending");
  }, [view, financeReady, router]);
  const folder = folders.find((f) => f.id === folderId);
  // Quick Find's Recent: the lists and Areas opened.
  useEffect(() => {
    if (!onPage) return;
    if (view === "area" && folderId) rememberRecent({ kind: "area", id: folderId });
    else if (["inbox", "today", "upcoming", "anytime", "someday", "logbook", "matrix"].includes(view)) rememberRecent({ kind: "list", id: view });
  }, [onPage, view, folderId]);
  const person = ([P1, P2] as const).find((p) => p === params.get("p")) ?? null;
  // Category filter chips (like Things' tag chips) on the lists and an Area: ?cat=<id>. Home
  // and the counts there always show everything.
  const catParam = params.get("cat");
  const catFilter = view !== "home" && catParam && categories.some((c) => c.id === catParam) ? catParam : null;
  const cards = useMemo(() => {
    if (!catFilter) return allCards;
    const inCat = new Set(cardCategories.filter((l) => l.category_id === catFilter).map((l) => l.card_id));
    return allCards.filter((c) => inCat.has(c.id));
  }, [allCards, cardCategories, catFilter]);
  const setCat = (id: string | null) => {
    const q = new URLSearchParams(params.toString());
    if (id) q.set("cat", id);
    else q.delete("cat");
    const qs = q.toString();
    router.replace(`${onPage ? path : "/projects"}${qs ? `?${qs}` : ""}`, { scroll: false });
  };
  const catChips = (
    <CategoryFilter cardIds={allCards.filter((c) => !c.archived_at && (view !== "area" || c.folder_id === (folderId ?? null))).map((c) => c.id)} value={catFilter} onChange={setCat} />
  );
  const grouping = (["status", "area", "due"] as const).find((g) => g === params.get("g")) ?? "status";

  function go(next: { l?: ListKey; f?: string | null; p?: Person | null; g?: Grouping }) {
    const q = new URLSearchParams(params.toString());
    for (const key of ["l", "f", "p", "g"] as const) {
      const value = next[key];
      if (value === undefined) continue;
      if (value && !(key === "l" && value === "home")) q.set(key, value);
      else q.delete(key);
    }
    if (next.l && next.l !== "area" && next.f === undefined) q.delete("f");
    // A category filter belongs to the list it was picked on, so moving to another list drops it.
    if (next.l !== undefined || next.f !== undefined) q.delete("cat");
    const s = q.toString();
    router.push(`${onPage ? path : "/projects"}${s ? `?${s}` : ""}`, { scroll: true });
  }
  const href = (next: { l?: ListKey; f?: string | null }) => {
    const q = new URLSearchParams();
    if (next.l && next.l !== "home") q.set("l", next.l);
    if (next.f) q.set("f", next.f);
    if (person) q.set("p", person);
    const s = q.toString();
    return `${onPage ? path : "/projects"}${s ? `?${s}` : ""}`;
  };

  const today = todayISO();
  const month = today.slice(0, 7);
  const mineCard = (c: Card) => !person || c.assignee === person || c.assignee === "both";
  // Worked out again only when the data, the person or the day changes, not on every tap.
  // (listBuckets reads today's date itself; `today` is listed so midnight still refreshes it.)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const buckets = useMemo(() => listBuckets(cards, maintenance, person, items, todos), [cards, maintenance, person, items, todos, today]);
  const { active, anytime } = buckets;
  const someday = buckets.someday;
  const somedayTodos = todos.filter((t) => !t.done && t.someday && (!folderId || t.folder_id === folderId)).sort((a, b) => a.position - b.position);
  const inArea = (c: Card) => c.folder_id === (folderId ?? null);
  const logbook = cards
    .filter((c) => c.status === "done" && !c.archived_at && mineCard(c))
    .sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""));

  // Group and sort / ••• More: this list's view and its rows.
  const lv = useListView(view);
  const viewEntries: Entry[] = (() => {
    const futureWhen = (d: string | null | undefined) => !!d && d > today;
    const liveIds = new Set(cards.filter((c) => !c.archived_at).map((c) => c.id));
    switch (view) {
      case "today":
        return listEntries({ cards: buckets.todayCards, steps: buckets.stepsToday, todos: buckets.todosToday, maintenance: maintenance.filter((m) => m.next_due && daysFromToday(m.next_due) <= 0) });
      case "upcoming":
        return listEntries({
          cards: buckets.scheduled.filter((c) => (cardDay(c, today) ?? "") > today),
          todos: todos.filter((t) => !t.done && futureWhen(t.when_on)),
          steps: items.filter((i) => futureWhen(i.when_on) && !i.done && !i.is_heading && liveIds.has(i.card_id)),
          maintenance: maintenance.filter((m) => m.next_due && m.next_due > today && daysFromToday(m.next_due) < 60),
        });
      case "anytime":
        return listEntries({ cards: anytime, steps: [], todos: todos.filter((t) => !t.done && !t.someday && !futureWhen(t.when_on)), maintenance: [] });
      case "someday":
        return listEntries({ cards: someday.filter((c) => !folderId || inArea(c)), steps: [], todos: somedayTodos, maintenance: [] });
      case "logbook":
        return listEntries({ cards: logbook.filter((c) => !folderId || inArea(c)), steps: [], todos: todos.filter((t) => t.done && (!folderId || t.folder_id === folderId)), maintenance: [] });
      default:
        return [];
    }
  })();
  // This month's spending per Area (expenses on that Area's projects).
  const folderOf = new Map(cards.map((c) => [c.id, c.folder_id]));
  const spentIn = (fid: string | null) =>
    expenses
      .filter((e) => e.spent_on.startsWith(month) && e.card_id && folderOf.get(e.card_id) === fid)
      .reduce((n, e) => n + e.amount, 0);
  const monthName = fromISO(`${month}-01`).toLocaleDateString("en-US", { month: "short" });

  // The search lives in the address (?q=), so the computer menu's search box drives it too.
  // The box keeps what's typed itself (a navigation per letter can drop letters), writes the
  // address quietly, and picks up a new ?q= when the address changes from elsewhere.
  const qParam = params.get("q") ?? "";
  const [search, setTyped] = useState(qParam);
  const [seenQ, setSeenQ] = useState(qParam);
  if (qParam !== seenQ) {
    setSeenQ(qParam);
    setTyped(qParam);
  }
  const setSearch = (text: string) => {
    setTyped(text);
    setSeenQ(text);
    const next = new URLSearchParams(window.location.search);
    if (text) next.set("q", text);
    else next.delete("q");
    const s = next.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${s ? `?${s}` : ""}`);
  };
  const q = search.trim().toLowerCase();
  const matches = (c: Card) =>
    !q ||
    c.title.toLowerCase().includes(q) ||
    c.notes.toLowerCase().includes(q) ||
    items.some((i) => i.card_id === c.id && i.title.toLowerCase().includes(q)) ||
    cardCategories.some((l) => l.card_id === c.id && categories.some((k) => k.id === l.category_id && k.name.toLowerCase().includes(q)));

  const desktop = useIsDesktop();
  // On a computer the lists use the width (design had only phone screens for these).
  const wide = desktop;
  const meAs: Person | null = me.user_id ? (me.user_id === OWNER_ID ? P1 : P2) : null;
  // The Dashboard is gone. Its old address goes Home (Today on a
  // computer), and a computer's Home goes to Today, since its menu already has the lists.
  useEffect(() => {
    if (!onPage) return;
    if (view === "review" || (desktop && view === "home" && !qParam)) router.replace(desktop ? "/projects?l=today" : "/projects");
  }, [onPage, view, desktop, qParam, router]);

  function newProject(title: string) {
    const status: Status = view === "someday" ? "someday" : "todo";
    const id = actions.createCard(title, status, view === "area" ? folderId : null, person, false, privateNew || params.get("new") === "private" ? me.user_id || null : null);
    setSheet(null);
    router.push(`/projects/${id}`);
  }

  // The floating + opens a small menu like Things: New to Inbox, New Project, New Area.
  // A new project lands in the Area (or Someday) being looked at.

  const backTo =
    (view === "someday" || view === "logbook") && folderId
      ? { href: href({ l: "area", f: folderId }), label: folder?.name ?? "Back" }
      : { href: href({}), label: "Home" };

  // The Area's own actions, at the bottom of its ••• More.
  const areaMenu = folder
    ? [
        ...(categoriesReady ? [{ label: "Filter by Category", icon: <CategoryGlyph />, onClick: () => setCatPick(true) }] : []),
        { label: "New Project", icon: <CirclePlusGlyph />, onClick: () => setAreaAdd("project") },
        { label: "New from Template", icon: <CirclePlusGlyph />, onClick: () => router.push(href({ l: "area", f: folder.id }) + "&new=template") },
        ...(todosReady ? [{ label: "New To-Do", icon: <PlusGlyph />, onClick: () => setAreaAdd("todo") }] : []),
        { label: "Select", icon: <SelectGlyph />, onClick: () => setAreaSelect(true) },
        { label: "Paste", icon: <PasteGlyph />, onClick: () => pasteProjects(folder.id) },
      ]
    : [];
  const checkMaint = (m: MaintenanceItem) => {
    const undo = actions.completeMaintenance(m.id);
    showToast(`${m.title} done`, undo);
  };  const grouped = (
    <GroupedList list={view} entries={viewEntries} view={lv.view} items={items} folders={folders} onCheck={(m) => checkMaint(m)} onToast={(l, u) => showToast(l, u)} />
  );
  const completed = !lv.view.hideDone && view !== "logbook" && (
    <CompletedToday cards={cards.filter((c) => !folderId || inArea(c))} todos={todos} folders={folders} onToast={(l, u) => showToast(l, u)} />
  );



  return (
    <DetailsContext.Provider value={lv.view.details}>
    <WhenContext.Provider value={whenReady(allCards) ? (c) => setWhenId(c.id) : null}>
    <BoardBackdrop board="projects"className="min-h-[calc(100dvh-env(safe-area-inset-top))] min-w-0 flex-1">
      <main
        className={`relative mx-auto w-full min-w-0 px-4 pt-3 pb-36 md:px-6 md:pt-8 ${
          // The Matrix fills the screen from a tablet up.
          view === "matrix" ? "md:max-w-none lg:px-10" : wide ? "max-w-[1320px] lg:pr-12 lg:pl-[102px]" : "max-w-[760px]"
        }`}
      >
        {view !== "home" && (
          // The computer Inbox draws its own back pill in its left pane.
          // An Area page uses the full width on a computer, like a project page (2026-10-23).
          // On a computer the back pill and the ⋯ hide (the menu gets you around, and the ⋯
          // joins the ••• by the name), so the row is just a little space, like Things' top.
          <div className={`mb-2 flex h-11 items-center gap-2 lg:h-8 ${view === "review" ? "hidden" : ""}`}>
            <BackPill href={backTo.href} label={backTo.label} />
            <span className="flex-1" />
          </div>
        )}

        {view === "home" && (
          <div className="md:hidden">
            <PhoneHome
              results={q ? active.filter(matches) : null}
              counts={buckets.counts}
              todayLate={buckets.todayLate}
              inboxCount={inboxReady ? inbox.length : null}
              hrefFor={(l) => href({ l })}
              areaHref={(id) => href({ l: "area", f: id })}
              folders={folders}
              cards={active}
              items={items}
              adding={adding}
              onAdded={() => setAdding(null)}
              onToast={showToast}
              onPicking={setPicking}
            />
          </div>
        )}
        {view === "home" && (
          // Home from a tablet up (2026-11-14: the Dashboard is gone; its parts
          // live in Today, Upcoming, Anytime, Statistics and Finance). A tablet has no menu of
          // lists, so they sit here; a computer goes straight to Today unless it's searching.
          <div className="max-md:hidden">
            <div className="flex items-center gap-2.5 pt-2">
              <h1 className="on-bg flex-1 text-[28px] leading-9 font-semibold">{q ? "Search" : "Home"}</h1>
              <PersonMenu
                value={person}
                onChange={(p) => go({ p })}
                triggerClassName="flex h-9 shrink-0 items-center gap-1.5 rounded-pill bg-surface pr-2.5 pl-1 text-[13px] font-semibold"
                trigger={
                  <>
                    <span className="flex">
                      <Avatar person={P1} ring dim={person === P2} />
                      <span className="-ml-2">
                        <Avatar person={P2} ring dim={person === P1} />
                      </span>
                    </span>
                    {!person ? "All" : person === meAs ? "Mine" : personName(person)}
                  </>
                }
              />
            </div>
            <label className="mt-2.5 flex h-[38px] items-center gap-2 rounded-lg bg-well px-3 lg:hidden lg:menu-collapsed:flex">
              <SearchIcon className="size-[15px] text-muted" />
              <span className="sr-only">Search projects</span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search projects, notes, steps"
                className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted"
              />
            </label>

            {!q && (
              <TabletLists
                counts={buckets.counts}
                todayLate={buckets.todayLate}
                inboxCount={inboxReady ? inbox.length : null}
                hrefFor={(l) => href({ l })}
                finance={financeReady}
                meals={mealsReady}
              />
            )}

            <div className="flex items-baseline px-1 pt-7 pb-2">
              <h2 className="on-bg flex-1 text-[20px] font-semibold">{q ? "Matching projects" : "Areas"}</h2>
              <Link href={href({ l: "all" })} className="on-bg text-[15px] font-semibold text-accent">
                All projects ›
              </Link>
            </div>
            <AreaSections
              folders={folders}
              cards={active.filter(matches)}
              items={items}
              searching={!!q}
              meta={(fid, n, late, shut) => {
                if (shut) return `${n} ${n === 1 ? "project" : "projects"}${late ? ` · ${late} late` : ""}`;
                const spent = spentIn(fid);
                return spent > 0 ? `${money(Math.round(spent))} in ${monthName}` : "";
              }}
              areaHref={(id) => href({ l: "area", f: id })}
            />
          </div>
        )}

        {view === "area" && (
          <AreaPage
            // A new Area starts fresh: picking (and its picked rows) ends when the Area changes.
            key={folder?.id ?? "none"}
            folder={folder}
            folders={folders}
            cards={active.filter(inArea)}
            items={items}
            chips={catChips}
            adding={areaAdd}
            onAdded={() => setAreaAdd(null)}
            onToast={showToast}
            selecting={areaSelect}
            onSelecting={setAreaSelect}
            deskMenu={areaMenu}
          />
        )}

        {view === "all" && desktop && (
          <AllTable
            cards={active}
            items={items}
            folders={folders}
            grouping={grouping}
            onGrouping={(g) => go({ g })}
            onNew={() => setSheet("project")}
            spentOn={(id) => expenses.filter((e) => e.card_id === id).reduce((n, e) => n + e.amount, 0)}
          />
        )}
        {view === "all" && !desktop && (
          <>
            <PageTitle title="All projects" count={active.length} spread />
            <IosSegmented
              className="mt-2.5"
              label="Group projects"
              value={grouping}
              options={[
                ["status", "By status"],
                ["area", "By area"],
                ["due", "By due date"],
              ]}
              onChange={(g) => go({ g })}
            />
            <Grouped cards={active} items={items} folders={folders} grouping={grouping} rowStyle="all" />
            <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft mt-4 overflow-hidden">
              <ListRow href={href({ l: "someday" })} label="Someday" count={String(someday.length)} />
              <ListRow
                href={href({ l: "logbook" })}
                label="Logbook"
                count={`${logbook.filter((c) => (c.completed_at ?? "").startsWith(today.slice(0, 4))).length} done this year`}
              />
            </section>
          </>
        )}

        {/* Things' Inbox on a phone too. */}
        {view === "inbox" && <InboxDesk />}

        {view === "spending" && (
          <>
            <PageTitle title="Spending" />
            <div className="lg:max-w-[880px]">
              <Spending />
            </div>
          </>
        )}

        {view === "today" && (
          // Things' Today on a phone too.
          <>
            <ViewTitle list="today" title="Today" entries={viewEntries} onToast={showToast} />
            {catChips}
            <MealsToday />
            <HabitsToday />
            {lv.view.custom ? grouped : <DeskToday
              cards={buckets.todayCards}
              steps={buckets.stepsToday}
              todos={buckets.todosToday}
              maintenance={maintenance}
              items={items}
              folders={folders}
              onCheck={checkMaint}
              onToast={showToast}
            />}
            {/* Chores sit at the bottom of Today. */}
            <div className="mt-6">
              <ChoresToday person={person} />
            </div>
            {completed}
          </>
        )}

        {view === "upcoming" && (
          <>
            {/* Things' Upcoming on a phone too: the icon, then each day. */}
            <ViewTitle list="upcoming" title="Upcoming" entries={viewEntries} onToast={showToast} />
            {catChips}
            {lv.view.custom ? grouped : <DeskUpcoming person={person} cards={buckets.scheduled} todos={todos} maintenance={maintenance} items={items} folders={folders} onCheck={checkMaint} onToast={showToast} />}
            {completed}
          </>
        )}

        {view === "anytime" && (
          // Things' Anytime and Someday on a phone too.
          <>
            <ViewTitle list="anytime" title="Anytime" entries={viewEntries} onToast={showToast} />
            {catChips}
            {lv.view.custom ? grouped : <DeskAnytime cards={anytime} active={active} todos={todos} items={items} folders={folders} onToast={showToast} />}
            {completed}
          </>
        )}

        {view === "someday" && (
          <>
            <ViewTitle list="someday" title="Someday" entries={viewEntries} onToast={showToast} />
            {catChips}
            {lv.view.custom ? grouped : <DeskSomeday cards={someday.filter((c) => !folderId || inArea(c)).sort(byPriorityThenPosition)} todos={somedayTodos} items={items} folders={folders} onToast={showToast} />}
            {completed}
          </>
        )}

        {view === "matrix" && (
          // The Eisenhower Matrix, like TickTick's (2026-11-07): active projects by priority.
          <>
            <PageTitle title="Matrix" icon="matrix" />
            {catChips}
            <EisenhowerMatrix cards={active.filter((c) => !folderId || inArea(c))} items={items} onToast={showToast} />
          </>
        )}

        {view === "filter" && (
          // A saved filter (2026-11-13): your own smart list.
          <FilterPage id={params.get("id")} onToast={showToast} />
        )}

        {view === "logbook" && (
          <>
            <ViewTitle list="logbook" title="Logbook" entries={viewEntries} onToast={showToast} />
            {catChips}
            {lv.view.custom ? grouped : <DeskLogbook cards={logbook.filter((c) => !folderId || inArea(c))} todos={todos.filter((t) => t.done && (!folderId || t.folder_id === folderId))} folders={folders} onToast={showToast} />}
          </>
        )}

        {view !== "review" && view !== "spending" && !picking && !areaSelect && (
          <button
            type="button"
            aria-label={sheet === "menu" ? "Close" : "Add"}
            aria-expanded={sheet === "menu"}
            data-shortcut="new"
            onClick={() => {
              // Inside an Area the + adds a to-do right in the list (like Things).
              if (view === "area" && folder && todosReady) return setAreaAdd("todo");
              setSheet(sheet === "menu" ? null : "menu");
            }}
            // On a computer the bottom toolbar does this instead (like Things, 2026-10-23).
            className="bg-accent hover:bg-accent-hover text-accent-ink fixed right-5 bottom-[calc(var(--tabbar)+1.25rem)] z-40 flex size-[58px] items-center justify-center rounded-pill md:right-8 md:bottom-8 lg:hidden"
          >
            <PlusIcon className={`size-6 transition-transform ${sheet === "menu" ? "rotate-45" : ""}`} />
          </button>
        )}
        {desktop && view !== "spending" && !picking && !areaSelect && (
          <DeskToolbar
            onNew={() => {
              // Inside an Area a to-do is typed right into the list; elsewhere the New To-Do card.
              if (view === "area" && folder && todosReady) return setAreaAdd("todo");
              setSheet(inboxReady ? "capture" : "project");
            }}
            onNewProject={view === "area" && folder ? () => setAreaAdd("project") : undefined}
            onToast={showToast}
          />
        )}
        {sheet === "menu" && (
          <PlusMenu
            onClose={() => setSheet(null)}
            onPick={(k) => {
              // New Expense / Scan Receipt go to Finance's own screens (since 2026-10-13).
              if (k === "expense" || k === "scan") {
                setSheet(null);
                router.push(k === "scan" ? "/finance/scan" : "/finance/add");
                return;
              }
              setPrivateNew(k === "private");
              if (k !== "capture" && window.matchMedia("(max-width: 767px)").matches) {
                setSheet(null);
                setAdding(k === "area" ? { kind: "area" } : { kind: "project", folder: view === "area" ? folderId : null, private: k === "private" });
                if (view !== "home") go({ l: "home" });
                return;
              }
              setSheet(k === "private" || (k === "capture" && !inboxReady) ? "project" : k);
            }}
            showInbox={inboxReady}
            showMoney={financeReady}
            showPrivate={privateReady}
            where={view === "area" ? folder?.name ?? null : view === "someday" ? "Someday" : null}
          />
        )}
        {catPick && (
          <Sheet open onClose={() => setCatPick(false)} title="Filter by Category">
            <div className="divide-y divide-line-soft overflow-hidden rounded-lg bg-well">
              {[{ id: null as string | null, name: "All" }, ...categories].map((c) => (
                <button
                  key={c.id ?? "all"}
                  type="button"
                  onClick={() => {
                    setCat(c.id);
                    setCatPick(false);
                  }}
                  className="flex min-h-[50px] w-full items-center gap-3 px-4 text-left text-[17px] font-semibold"
                >
                  {c.id && <CategoryGlyph className="size-[18px] text-muted" />}
                  <span className="flex-1">{c.name}</span>
                  {catFilter === c.id && <span className="text-accent">✓</span>}
                </button>
              ))}
            </div>
          </Sheet>
        )}
        {(sheet === "area" || params.get("add") === "area") && (
          <NewAreaSheet
            onClose={() => {
              setSheet(null);
              if (params.get("add")) router.replace(href({ l: view, f: folderId }));
            }}
            onCreate={(name) => {
              const id = actions.createFolder(name);
              setSheet(null);
              router.push(href({ l: "area", f: id }));
            }}
          />
        )}
        {(sheet === "project" || params.get("new") === "1" || params.get("new") === "private") && (
          <NewCardSheet
            heading={privateNew || params.get("new") === "private" ? "New private project" : undefined}
            where={view === "area" ? folder?.name ?? "No Area" : view === "someday" ? "Someday" : "Up next"}
            onClose={() => {
              setSheet(null);
              if (params.get("new")) router.replace(href({ l: view, f: folderId }));
            }}
            onCreate={newProject}
          />
        )}
        {params.get("new") === "filter" && (
          <FilterEditor onClose={() => router.replace(href({ l: "today" }))} onSaved={(id) => router.replace(filterHref(id))} />
        )}
        {params.get("new") === "template" && (
          <TemplatePicker
            folderId={view === "area" ? folderId : null}
            onClose={() => router.replace(href({ l: view, f: folderId }))}
            onMade={(id, name) => {
              router.push(`/projects/${id}`);
              carryToast(`Made "${name}" from its template`, () => actions.deleteCard(id));
            }}
          />
        )}
        {(sheet === "capture" || params.get("add") === "capture") && (
          <NewTodoCard
            defaultArea={view === "area" && todosReady ? (folderId ?? null) : null}
            onClose={() => {
              setSheet(null);
              if (params.get("add")) router.replace(href({ l: view, f: folderId }));
            }}
          />
        )}
        {whenId && cards.some((c) => c.id === whenId) && (
          <WhenSheet card={cards.find((c) => c.id === whenId)!} onClose={() => setWhenId(null)} onDone={(label, undo) => showToast(label, undo)} />
        )}
        {toast}
      </main>
    </BoardBackdrop>
    </WhenContext.Provider>
    </DetailsContext.Provider>
  );
}

const byDue = (a: Card, b: Card) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999");

function PageTitle({ title, count, spread = false, icon, right }: { title: string; count?: number; spread?: boolean; icon?: string; right?: React.ReactNode }) {
  return (
    <div className="px-1">
      <div className={`flex gap-2.5 ${icon ? "items-center lg:gap-2" : "items-baseline"}`}>
        {/* The list's own icon before its name, like Things. */}
        {icon && <ListIcon list={icon} size={36} />}
        <h1 className={`on-bg min-w-0 truncate text-[28px] leading-9 font-semibold ${icon ? "" : "lg:text-[26px]"} ${spread || right ? "flex-1" : ""}`}>{title}</h1>
        {count !== undefined && <span className="on-bg-muted text-[17px] font-semibold text-muted">{count}</span>}
        {right}
      </div>
    </div>
  );
}

/** A plain link row in a card group: icon, name, count, chevron. */
function ListRow({
  href,
  icon,
  label,
  count,
  countTone = "text-muted",
}: {
  href: string;
  icon?: string;
  label: string;
  count?: string;
  countTone?: string;
}) {
  return (
    <Link href={href} className="flex min-h-[46px] items-center gap-3 px-3.5">
      {icon && <ListIcon list={icon} size={26} />}
      <span className="flex-1 text-[16px] font-semibold">{label}</span>
      {count && <span className={`text-[15px] font-semibold tabular-nums ${countTone}`}>{count}</span>}
      <RowChevron />
    </Link>
  );
}

// ---------- Home on a phone, like Things: plain rows, Areas with their projects ----------

export type InlineAdd = { kind: "project"; folder: string | null; private?: boolean } | { kind: "area" };

/** A project row's ★ (Today) or ☾ (This Evening) and its $ (things to buy), placed between the
 *  circle and the title like Things. Pulls the title in a little so
 *  the marks read as part of it. */
function RowMarks({ when, cardId }: { when: string | null; cardId: string }) {
  return (
    // The same ★ and $ as steps and to-dos, with the row's own gap before the title.
    <span className="-mr-1.5 flex shrink-0 items-center gap-0.5 empty:hidden lg:-mr-1">
      {when === "Today" && (
        <span aria-label="In Today" className="flex">
          <StarGlyph className={TODAY_STAR} />
        </span>
      )}
      {when === "This Evening" && (
        <span className="text-[15px] leading-none text-lavender" aria-label="In This Evening">
          ☾
        </span>
      )}
      <BuyMark cardId={cardId} />
    </span>
  );
}

function PhoneHome({
  results,
  counts,
  todayLate,
  inboxCount,
  hrefFor,
  areaHref,
  folders,
  cards,
  items,
  adding,
  onAdded,
  onToast,
  onPicking,
}: {
  results: Card[] | null;
  counts: Record<"today" | "upcoming" | "anytime" | "someday" | "maintenance", number>;
  todayLate: boolean;
  inboxCount: number | null;
  hrefFor: (l: ListKey) => string;
  areaHref: (id: string) => string;
  folders: Folder[];
  cards: Card[];
  items: Item[];
  /** A new project or Area being typed right in the list (from the + menu), like Things. */
  adding: InlineAdd | null;
  onAdded: () => void;
  onToast: (label: string, undo: () => void) => void;
  /** Tells the page when picking rows starts and ends (it hides the + meanwhile). */
  onPicking: (on: boolean) => void;
}) {
  const openProject = useOpenProject();
  const paneSingle = usePaneSingle();
  const showCalendar = useShowCalendar();
  const folded = useFoldedAreas();
  const { mine, actions } = useStore();
  const homeRef = useRef<HTMLDivElement>(null);
  // One tap highlights a project, a second opens it, like an Area page.
  const { tap, lit } = useDoubleTap();
  // Picking rows, like Things: swipe a project or Area left (right to left) to start, tap more to add them, then
  // When / Move / Delete / ⋯ from the bar at the bottom. Keys are p:<card id> and a:<Area id>.
  const [picked, setPicked] = useState<string[] | null>(null);
  const pick = (key: string) => {
    setPicked((now) => (now ? (now.includes(key) ? now.filter((k) => k !== key) : [...now, key]) : [key]));
    onPicking(true);
  };
  const stopPicking = () => {
    setPicked(null);
    onPicking(false);
  };
  // Leaving Home ends picking, so the + comes back.
  useEffect(() => () => onPicking(false), [onPicking]);
  const pickedCards = cards.filter((c) => picked?.includes(`p:${c.id}`));
  const pickedAreas = folders.filter((f) => picked?.includes(`a:${f.id}`));
  const sorted = [...folders].sort((a, b) => a.position - b.position);
  const areaIds = sorted.map((f) => f.id);
  // One list, like Things: projects with no Area (at the top, or right after any Area), then
  // each Area's header and its projects. Press and hold any row, then drag (see `AreaTree`):
  // drop between rows, or hold a project over an Area's name to put it in. Saved for both of you.
  const { itemsIn, looseAfter } = treeSections(cards, areaIds, (c) => c.folder_id);
  const byId = new Map(cards.map((c) => [c.id, c]));
  // Without the home_after column (before its migration), no-Area projects stay at the top.
  const homeOrder = cards.length > 0 && "home_after" in cards[0];

  // Things' iPhone size: 17px regular text on 44px rows.
  const row = "flex h-11 items-center gap-3.5 px-1";
  const label = "on-bg min-w-0 flex-1 truncate text-[17px]";
  const listRow = (href: string, icon: string, name: string, count?: number, tone = "") => (
    <Link key={name} href={href} className={row}>
      <span className="flex w-7 shrink-0 justify-center">
        <ListIcon list={icon} size={22} />
      </span>
      <span className={label}>{name}</span>
      {!!count && <span className={`on-bg-muted text-[15px] tabular-nums ${tone || "text-muted"}`}>{count}</span>}
    </Link>
  );
  const projectRow = (c: Card) => {
    const steps = stepsFor(items, c.id);
    const due = dueBits(c);
    const when = whenLabel(c);
    return (
      <SwipeWhen key={c.id} card={c}>
        <Link
          href={`/projects/${c.id}`}
          onClick={(e) => tap(e, c.id, () => openProject(c.id), "project", paneSingle)}
          className={`${row} ${lit === c.id ? "rounded-lg bg-surface" : ""}`}
          draggable={false}
        >
          <span className="flex w-7 shrink-0 justify-center">
            <Pie fraction={steps.length ? steps.filter((s) => s.done).length / steps.length : 0} late={due?.tone === "late"} size={20} />
          </span>
          {/* The ★ / ☾ and $ sit between the circle and the title, like Things. */}
          <RowMarks when={when} cardId={c.id} />
          <span className={`${label} capitalize`}>{c.title}</span>
          <CategoryLabels cardId={c.id} />
          <PrivateMark card={c} />
          {due?.tone === "late" && <DueLabel {...due} />}
        </Link>
      </SwipeWhen>
    );
  };
  const areaHeader = (f: Folder, i: number) => {
    const shut = folded.includes(f.id);
    const count = itemsIn(f.id).length;
    return (
      <div className="flex h-11 items-center gap-1 pl-1">
        <Link href={areaHref(f.id)} className="flex min-w-0 flex-1 items-center gap-3.5 self-stretch" draggable={false}>
          <span className="flex w-7 shrink-0 justify-center">
            <AreaChip folder={f} color={`var(--area-${i % 4})`} size={17} />
          </span>
          <span className="on-bg min-w-0 truncate text-[17px] font-semibold">{f.name}</span>
          {shut && count > 0 && <span className="on-bg-muted shrink-0 text-[14px] text-muted">{count}</span>}
        </Link>
        <button
          type="button"
          aria-label={`${shut ? "Show" : "Hide"} ${f.name} projects`}
          aria-expanded={!shut}
          onClick={() => toggleFoldedArea(f.id)}
          className="on-bg-muted flex size-11 shrink-0 items-center justify-center text-muted"
        >
          <ChevronDown className={`size-[14px] transition-transform ${shut ? "-rotate-90" : ""}`} />
        </button>
      </div>
    );
  };
  // The new project's line goes at the end of its section; a new Area's at the very end.
  const addHere = (after: string | null) => {
    if (!adding) return null;
    // The key of the last row of an Area's own section (its header when it's empty or folded),
    // or of the top projects (null when there are none).
    const lastKey = (fid: string | null) => {
      if (!fid || !areaIds.includes(fid)) {
        const top = looseAfter(null);
        return top.length ? `p:${top[top.length - 1].id}` : null;
      }
      const own = folded.includes(fid) ? [] : itemsIn(fid);
      return own.length ? `p:${own[own.length - 1].id}` : `a:${fid}`;
    };
    const lastRow = () => {
      const a = areaIds[areaIds.length - 1];
      if (!a) return lastKey(null);
      const after = looseAfter(a);
      return after.length ? `p:${after[after.length - 1].id}` : lastKey(a);
    };
    const target = adding.kind === "area" ? lastRow() : lastKey(adding.folder);
    if (target !== after) return null;
    return (
      <InlineAddRow
        key="adding"
        kind={adding.kind}
        locked={adding.kind === "project" && adding.private}
        onDone={(text) => {
          if (text) {
            if (adding.kind === "area") actions.createFolder(text);
            else actions.createCard(text, "todo", adding.folder, null, true, adding.private ? mine.user_id || null : null);
          }
          onAdded();
        }}
      />
    );
  };

  // While picking, each row gets a round check on the right, and a tap adds or removes it.
  const pickable = (key: string, body: React.ReactNode) => (
    <div
      className={`relative ${picked ? "pr-10" : ""} ${picked?.includes(key) ? "rounded-lg bg-accent-soft" : ""}`}
      onClickCapture={
        picked
          ? (e) => {
              e.preventDefault();
              e.stopPropagation();
              pick(key);
            }
          : undefined
      }
    >
      {body}
      {picked && (
        <span
          aria-hidden
          className={`absolute top-1/2 right-1.5 flex size-[22px] -translate-y-1/2 items-center justify-center rounded-pill border-2 text-[12px] font-semibold ${
            picked.includes(key) ? "border-accent bg-accent text-accent-ink" : "border-overlay"
          }`}
        >
          {picked.includes(key) && "✓"}
        </span>
      )}
    </div>
  );

  return (
    <div ref={homeRef}>
      {/* Just the search bar on top; All projects, Weekly Review
          and Spending are links at the bottom. Pull the page down to jump into it. */}
      {/* While picking rows, Done takes the top (like Things), so Quick Find steps aside. */}
      {picked ? (
        <div className="mt-2.5 h-11" aria-hidden />
      ) : (
        // A tap (or a pull down from the top) focuses the Quick Find card's box, which opens it.
        <button
          type="button"
          onClick={() => document.getElementById("quick-find-input")?.focus()}
          className="mt-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-pill bg-well px-4 text-[17px] text-muted"
        >
          <SearchIcon className="size-[17px] shrink-0" />
          Quick Find
        </button>
      )}

      {results ? (
        <div className="mt-4">
          {results.length ? [...results].sort(byStatusThenPriority).map(projectRow) : <p className="on-bg-muted px-1 py-4 text-muted">No projects match.</p>}
        </div>
      ) : (
        <>
          <div className="mt-3">
            {inboxCount !== null && listRow(hrefFor("inbox"), "inbox", "Inbox", inboxCount, "")}
          </div>
          {/* Like Things: a small gap after Inbox, and Logbook set a little apart from Someday. */}
          <div className="mt-2.5">
            {listRow(hrefFor("today"), "today", "Today", counts.today, todayLate ? "text-err" : "")}
            {listRow(hrefFor("upcoming"), "upcoming", "Upcoming")}
            {listRow(hrefFor("anytime"), "anytime", "Anytime")}
            {listRow(hrefFor("someday"), "someday", "Someday")}
          </div>
          <div className="mt-2.5">
            {listRow(hrefFor("logbook"), "logbook", "Logbook")}
            {listRow(hrefFor("matrix"), "matrix", "Matrix")}
            <FilterRows
              row={(h, f) => (
                <Link key={f.id} href={h} className={row}>
                  <span className="flex w-7 shrink-0 justify-center">
                    <FilterIcon emoji={f.emoji} size={22} />
                  </span>
                  <span className={label}>{f.name}</span>
                </Link>
              )}
            />
          </div>
          {/* Maintenance lives on the bottom tab bar on a phone, so it isn't repeated here. */}
          {showCalendar && <div className="mt-5">{listRow("/calendar", "calendar", "Calendar")}</div>}
          {/* A hairline between the lists and the Areas with their projects, like Things. */}
          <hr className="mx-1 mt-5 border-0 border-t border-line-soft" />

          <SelectContext.Provider value={picked ? null : (c) => pick(`p:${c.id}`)}>
          <div className="mt-4">
            <AreaTree
              column="home"
              areaIds={areaIds}
              itemsIn={(id) => itemsIn(id).map((c) => c.id)}
              looseAfter={(id) => looseAfter(id).map((c) => c.id)}
              folded={folded}
              onMoveArea={(id, before) => actions.moveFolder(id, before)}
              onPlace={(id, before, group, spot) => {
                const card = byId.get(id);
                if (!card) return;
                const p = spotPatch(spot, { area: card.folder_id, after: card.home_after ?? null }, homeOrder);
                actions.placeCard(
                  id,
                  before,
                  group.map((g) => byId.get(g)!).filter(Boolean),
                  { ...("area" in p ? { folder_id: p.area } : {}), ...("after" in p ? { home_after: p.after } : {}) },
                );
              }}
              renderArea={(id, i, over) => pickable(`a:${id}`, (
                <div className={`rounded-lg ${over ? "bg-accent-soft ring-2 ring-accent" : ""}`}>
                  <SwipeRow onSelect={picked ? undefined : () => pick(`a:${id}`)}>{areaHeader(sorted.find((f) => f.id === id)!, i)}</SwipeRow>
                </div>
              ))}
              renderItem={(id) => pickable(`p:${id}`, projectRow(byId.get(id)!))}
              divider={<div className="mx-5 my-2.5 border-t border-line-soft" aria-hidden />}
              slotClass="rounded-xl"
              extra={addHere}
            />
          </div>
          </SelectContext.Provider>
          {/* The owner's way into Work mode: one more plain row under the Areas (2026-10-24). */}
          <ModeRow />
          {/* The rarer pages, quietly at the bottom like Things' Settings. */}
          <div className="on-bg-muted mt-10 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[15px] font-semibold text-muted">
            <Link href={hrefFor("all")} className="py-2">All projects</Link>
          </div>
          {picked && (
            <PickTools cards={pickedCards} areas={pickedAreas} folders={sorted} onDone={stopPicking} onToast={onToast} />
          )}
        </>
      )}
    </div>
  );
}

/** Everything for picked rows: the PickBar and its When, Move and Categories sheets, Delete
 *  (with a confirm) and Mark as done (with Undo). Used by the phone Home and an Area page. */
function PickTools({
  cards: pickedCards,
  areas: pickedAreas,
  folders: sorted,
  onDone: stopPicking,
  onToast,
}: {
  cards: Card[];
  areas: Folder[];
  folders: Folder[];
  onDone: () => void;
  onToast: (label: string, undo: () => void) => void;
}) {
  const { actions, categoriesReady } = useStore();
  const [pickSheet, setPickSheet] = useState<"when" | "move" | "categories" | null>(null);
  return (
    <>
            <PickBar
              cards={pickedCards}
              areas={pickedAreas}
              onDone={stopPicking}
              onWhen={() => setPickSheet("when")}
              onCategories={categoriesReady ? () => setPickSheet("categories") : undefined}
              onMove={() => setPickSheet("move")}
              onDelete={() => {
                const what = [
                  pickedCards.length && `${pickedCards.length} ${pickedCards.length === 1 ? "project" : "projects"}`,
                  pickedAreas.length && `${pickedAreas.length} ${pickedAreas.length === 1 ? "Area" : "Areas"}`,
                ]
                  .filter(Boolean)
                  .join(" and ");
                const note = pickedAreas.length ? " An Area's projects stay, with no Area." : "";
                if (!confirm(`Delete ${what}? Projects take their steps, photos and files with them. This can't be undone.${note}`)) return;
                pickedCards.forEach((c) => actions.deleteCard(c.id));
                pickedAreas.forEach((f) => actions.deleteFolder(f.id));
                stopPicking();
              }}
              onFinish={() => {
                // Undo puts each one back in its old column and spot.
                const was = pickedCards.map((c) => ({ id: c.id, back: { when_on: c.when_on ?? null, when_evening: !!c.when_evening, status: c.status, position: c.position, completed_at: c.completed_at } }));
                pickedCards.forEach((c) => actions.moveCard(c.id, "done"));
                onToast(`${was.length === 1 ? pickedCards[0].title : `${was.length} projects`} done`, () => was.forEach((w) => actions.restoreWhen(w.id, w.back)));
                stopPicking();
              }}
            />
          {pickSheet === "when" && pickedCards.length > 0 && (
            <WhenSheet cards={pickedCards} onClose={() => setPickSheet(null)} onDone={(label, undo) => (onToast(label, undo), stopPicking())} />
          )}
          {pickSheet === "categories" && pickedCards.length > 0 && (
            <CategoriesSheet cardIds={pickedCards.map((c) => c.id)} onClose={() => setPickSheet(null)} />
          )}
          {pickSheet === "move" && pickedCards.length > 0 && (
            <Sheet open onClose={() => setPickSheet(null)} title={`Move ${pickedCards.length === 1 ? "project" : `${pickedCards.length} projects`}`}>
              <div className="divide-y divide-line-soft overflow-hidden rounded-lg bg-well">
                {[{ id: null as string | null, name: "No Area" }, ...sorted].map((f) => (
                  <button
                    key={f.id ?? "none"}
                    type="button"
                    onClick={() => {
                      const was = pickedCards.map((c) => ({ id: c.id, folder: c.folder_id }));
                      pickedCards.forEach((c) => actions.updateCard(c.id, { folder_id: f.id }));
                      onToast(`Moved to ${f.name}`, () => was.forEach((w) => actions.updateCard(w.id, { folder_id: w.folder })));
                      stopPicking();
                    }}
                    className="flex min-h-[50px] w-full items-center px-4 text-left text-[17px] font-semibold"
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            </Sheet>
          )}
    </>
  );
}

/** The Area's ⋯ → Share: its projects and to-dos as a plain list, through the phone's share
 *  sheet, or copied when there isn't one. */
function shareArea(folder: Folder, cards: Card[], todos: Todo[], onToast: (label: string, undo: () => void) => void) {
  const text = [folder.name, ...cards.map((c) => `• ${c.title}`), ...todos.map((t) => `☐ ${t.title}`)].join("\n");
  if (navigator.share) {
    navigator.share({ title: folder.name, text }).catch(() => {});
    return;
  }
  navigator.clipboard?.writeText(text).then(
    () => onToast(`${folder.name} copied`, () => {}),
    () => {},
  );
}

function CirclePlusGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

function PlusGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function PasteGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="3" width="11" height="14" rx="2" fill="currentColor" fillOpacity="0.25" />
      <path d="M15 21H6a2 2 0 0 1-2-2V8" />
    </svg>
  );
}

function SelectGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M3 6h11M3 12h11M3 18h11" />
      <circle cx="19" cy="6" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.8" />
      <circle cx="19" cy="18" r="1.8" />
    </svg>
  );
}

function ShareGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 15V3M8 7l4-4 4 4M7 10H5v11h14V10h-2" />
    </svg>
  );
}

/** The bar while picking rows on the phone Home (like Things): Done at the top right, and
 *  When, Move, Delete and ⋯ (Mark done) floating at the bottom. */
function PickBar({
  cards,
  areas,
  onDone,
  onWhen,
  onMove,
  onDelete,
  onFinish,
  onCategories,
}: {
  cards: Card[];
  areas: Folder[];
  onDone: () => void;
  onWhen: () => void;
  onCategories?: () => void;
  onMove: () => void;
  onDelete: () => void;
  onFinish: () => void;
}) {
  const none = !cards.length && !areas.length;
  const onlyProjects = cards.length > 0;
  const btn = "flex h-11 items-center gap-1.5 rounded-pill px-3 text-[16px] font-semibold disabled:opacity-35";
  return (
    <>
      <button
        type="button"
        onClick={onDone}
        className="bg-accent hover:bg-accent-hover text-accent-ink fixed top-[calc(env(safe-area-inset-top)+0.6rem)] right-4 z-40 h-10 rounded-pill px-5 text-[16px] font-semibold"
      >
        Done
      </button>
      <div className="bg-ground border border-line fixed inset-x-4 bottom-[calc(var(--tabbar)+0.75rem)] z-40 mx-auto flex max-w-[400px] items-center justify-between rounded-pill px-2">
        <button type="button" disabled={!onlyProjects} onClick={onWhen} className={btn}>
          <StarGlyph className="size-[18px] text-yellow" /> When
        </button>
        <button type="button" disabled={!onlyProjects} onClick={onMove} className={btn}>
          <span className="text-[18px] leading-none">→</span> Move
        </button>
        <button type="button" disabled={none} onClick={onDelete} className={`${btn} text-err`}>
          <TrashGlyph /> Delete
        </button>
        {onlyProjects ? (
          <PopMenu
            label="More"
            align="right"
            buttonClassName="flex size-11 items-center justify-center rounded-pill text-[18px] font-semibold leading-none"
            items={[
              ...(onCategories ? [{ label: "Categories", icon: <CategoryGlyph />, onClick: onCategories }] : []),
              { label: cards.length === 1 ? "Mark as done" : `Mark ${cards.length} done`, onClick: onFinish },
            ]}
          >
            <Dots width={18} />
          </PopMenu>
        ) : (
          <span className="flex size-11 items-center justify-center opacity-35" aria-hidden>
            <Dots width={18} />
          </span>
        )}
      </div>
    </>
  );
}

function TrashGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </svg>
  );
}

/** A new project or Area typed right into the Home list (like Things). Enter or tapping away
 *  saves it; an empty line or Esc just closes. */
function InlineAddRow({ kind, locked, onDone }: { kind: "project" | "area" | "todo"; locked?: boolean; onDone: (text: string) => void }) {
  const [text, setText] = useState("");
  const done = useRef(false);
  const finish = (value: string) => {
    if (done.current) return;
    done.current = true;
    onDone(value.trim());
  };
  return (
    <div className={`flex items-center gap-3.5 rounded-lg bg-accent-soft px-1 ${kind === "area" ? "mt-5" : ""} h-11`}>
      <span className="flex w-7 shrink-0 justify-center text-muted">
        {kind === "area" ? (
          <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
            <path d="M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" />
            <path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" />
          </svg>
        ) : kind === "todo" ? (
          <span className="size-[20px] rounded-xs border-2 border-overlay" />
        ) : locked ? (
          <LockGlyph className="size-[18px]" />
        ) : (
          <Pie fraction={0} size={19} />
        )}
      </span>
      <input
        autoFocus
        ref={(el) => el?.scrollIntoView({ block: "center" })}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => finish(text)}
        onKeyDown={(e) => {
          if (e.key === "Enter") finish(text);
          if (e.key === "Escape") finish("");
        }}
        placeholder={kind === "area" ? "New Area" : kind === "todo" ? "New To-Do" : locked ? "New Private Project" : "New Project"}
        aria-label={kind === "area" ? "New Area name" : kind === "todo" ? "New to-do" : "New project name"}
        enterKeyHint="done"
        className={`min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-muted ${kind === "area" ? "font-semibold" : ""}`}
      />
    </div>
  );
}


// ---------- The lists at the top of Home ----------

/** The lists on the tablet's Home, which has no menu of lists (the computer's menu has them,
 *  so they hide there). */
function TabletLists({
  counts,
  todayLate,
  inboxCount,
  hrefFor,
  finance,
  meals,
}: {
  counts: Record<"today" | "upcoming" | "anytime" | "someday" | "maintenance", number>;
  todayLate: boolean;
  inboxCount: number | null;
  hrefFor: (l: ListKey) => string;
  finance: boolean;
  meals: boolean;
}) {
  const showCalendar = useShowCalendar();
  const n = (k: "today" | "upcoming" | "anytime" | "someday" | "maintenance") => (counts[k] ? String(counts[k]) : "");
  return (
    <section className="bg-surface/30 border border-line-soft rounded-lg mt-3 grid grid-cols-2 overflow-hidden lg:hidden [&>*]:border-line-soft [&>*:nth-child(even)]:border-l [&>*:nth-child(n+3)]:border-t">
      <ListRow href={hrefFor("inbox")} icon="inbox" label="Inbox" count={inboxCount ? String(inboxCount) : ""} />
      <ListRow href={hrefFor("today")} icon="today" label="Today" count={n("today")} countTone={todayLate ? "text-err" : "text-muted"} />
      <ListRow href={hrefFor("upcoming")} icon="upcoming" label="Upcoming" count={n("upcoming")} />
      <ListRow href={hrefFor("anytime")} icon="anytime" label="Anytime" count={n("anytime")} />
      <ListRow href={hrefFor("someday")} icon="someday" label="Someday" count={n("someday")} />
      <ListRow href={hrefFor("logbook")} icon="logbook" label="Logbook" />
      <ListRow href={hrefFor("matrix")} icon="matrix" label="Matrix" />
      <ListRow href="/maintenance" icon="maintenance" label="Upkeep" count={n("maintenance")} countTone="text-warn" />
      {showCalendar && <ListRow href="/calendar" icon="calendar" label="Calendar" />}
      {finance && <ListRow href="/finance" icon="finance" label="Finance" />}
      {meals && <ListRow href="/meals" icon="meals" label="Meals" />}
    </section>
  );
}

// ---------- Areas on Home, each folding open and shut ----------

function AreaSections({
  folders,
  cards,
  items,
  searching,
  meta,
  areaHref,
}: {
  folders: Folder[];
  cards: Card[];
  items: Item[];
  searching: boolean;
  meta: (folderId: string | null, count: number, late: number, shut: boolean) => string;
  areaHref: (id: string) => string;
}) {
  const folded = useFoldedAreas();
  const sorted = [...folders].sort((a, b) => a.position - b.position);
  const groups: { id: string; folder: Folder | undefined; name: string; color: string; cards: Card[] }[] = sorted.map((f, i) => ({
    id: f.id,
    folder: f,
    name: f.name,
    color: `var(--area-${i % 4})`,
    cards: cards.filter((c) => c.folder_id === f.id),
  }));
  const loose = cards.filter((c) => !c.folder_id || !folders.some((f) => f.id === c.folder_id));
  if (loose.length) groups.push({ id: "none", folder: undefined, name: "No Area", color: "var(--muted)", cards: loose });
  const shown = searching ? groups.filter((g) => g.cards.length) : groups;
  if (!shown.length)
    // An empty list is just a blank page; a search says it found nothing.
    return searching ? <p className="on-bg-muted px-1 py-4 text-muted">No projects match.</p> : null;

  return (
    <div className="flex flex-col gap-2.5 lg:block lg:columns-2 lg:gap-4">
      {shown.map((g) => {
        const shut = !searching && folded.includes(g.id);
        const late = g.cards.filter((c) => c.due_date && daysFromToday(c.due_date) < 0).length;
        const head = (
          <>
            <AreaChip folder={g.folder} color={g.color} />
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{g.name}</span>
            <span className="shrink-0 text-[13px] text-muted">{meta(g.id === "none" ? null : g.id, g.cards.length, late, shut)}</span>
            {g.id !== "none" && <RowChevron />}
          </>
        );
        return (
          <section key={g.id} className="bg-surface/30 border border-line-soft rounded-lg overflow-hidden lg:mb-4 lg:break-inside-avoid">
            <div className="flex items-center gap-1.5 py-1 pr-3.5 pl-1">
              <button
                type="button"
                aria-label={`${shut ? "Show" : "Hide"} ${g.name}`}
                aria-expanded={!shut}
                onClick={() => toggleFoldedArea(g.id)}
                className="flex size-9 shrink-0 items-center justify-center rounded-pill text-muted"
              >
                <ChevronDown className={`size-[13px] transition-transform ${shut ? "-rotate-90" : ""}`} />
              </button>
              {g.id === "none" ? (
                <span className="flex min-h-9 min-w-0 flex-1 items-center gap-2.5">{head}</span>
              ) : (
                <Link href={areaHref(g.id)} className="flex min-h-9 min-w-0 flex-1 items-center gap-2.5">
                  {head}
                </Link>
              )}
            </div>
            {!shut && (
              <div className="pb-1">
                {g.cards.length ? (
                  [...g.cards].sort(byStatusThenPriority).map((c) => <ProjectRow key={c.id} card={c} items={items} style="home" />)
                ) : (
                  <p className="px-4 pb-2.5 text-[14px] text-muted">No active projects.</p>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

const STATUS_ORDER: Record<Status, number> = { doing: 0, todo: 1, on_hold: 2, someday: 3, done: 4 };
const byStatusThenPriority = (a: Card, b: Card) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || byPriorityThenPosition(a, b);

// ---------- An Area's page ----------

/** The Area's name at the top of its page: tap it (or ⋯ → Rename) to rename; Enter or tapping
 *  away saves, Esc cancels. */
function AreaName({ folder, draft, setDraft }: { folder: Folder; draft: string | null; setDraft: (v: string | null) => void }) {
  const { actions } = useStore();
  const big = "on-bg min-w-0 text-[28px] leading-9 font-semibold lg:text-[28px]";
  if (draft === null)
    return (
      <h1 className="min-w-0">
        <button type="button" onClick={() => setDraft(folder.name)} title="Rename" className={`${big} block max-w-full truncate text-left`}>
          {folder.name}
        </button>
      </h1>
    );
  const save = () => {
    const name = draft.trim();
    if (name && name !== folder.name) actions.renameFolder(folder.id, name);
    setDraft(null);
  };
  return (
    <input
      autoFocus
      aria-label="Area name"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(null);
      }}
      enterKeyHint="done"
      className={`${big} w-full flex-1 rounded-sm bg-transparent outline-none`}
    />
  );
}

/** An Area, like Things: the Area's icon and name with a •••
 *  (Rename, Delete Area), its active projects as plain rows in their saved order, then its
 *  to-dos (todos table): checkbox items that belong to the Area, not to a project. The + adds a
 *  to-do; the ⋯ at the top adds a project. Up next, Someday and the Logbook live on Home. */
function AreaPage({
  folder,
  folders,
  cards,
  items,
  chips,
  adding,
  onAdded,
  onToast,
  selecting,
  onSelecting,
  deskMenu = [],
}: {
  folder: Folder | undefined;
  folders: Folder[];
  cards: Card[];
  items: Item[];
  chips?: React.ReactNode;
  adding: "todo" | "project" | null;
  onAdded: () => void;
  onToast: (label: string, undo: () => void) => void;
  /** Picking the Area's projects (the ⋯'s Select, or a project swiped right to left). */
  selecting: boolean;
  onSelecting: (on: boolean) => void;
  /** The Area's own actions from the page (Filter by Category, New Project, New To-Do, Select, Paste), at the bottom of More. */
  deskMenu?: { label: string; icon: React.ReactNode; onClick: () => void }[];
}) {
  const paneIs = usePaneIs();
  const openProject = useOpenProject();
  const paneSingle = usePaneSingle();
  const openTodoPane = useOpenTodoPane();
  const { actions, todos: allTodos, cards: allCards, categoriesReady, todoItems, todoBuys } = useStore();
  const [picked, setPicked] = useState<string[]>([]);
  const [activities, setActivities] = useState(false);
  // Group and sort / ••• More for this Area, saved per Area on this device.
  const areaKey = `area.${folder?.id ?? "none"}`;
  const lv = useListView(areaKey);
  const facts = useEntryFacts();
  const [catsFor, setCatsFor] = useState(false);
  const pick = (id: string) => {
    setPicked((now) => (now.includes(id) ? now.filter((k) => k !== id) : [...now, id]));
    onSelecting(true);
  };
  const stopPicking = () => {
    setPicked([]);
    onSelecting(false);
  };
  // Leaving the Area ends picking, so the + comes back.
  useEffect(() => () => onSelecting(false), [onSelecting]);
  const router = useRouter();
  // One tap highlights a project, a second opens it, like Things.
  const { tap, lit } = useDoubleTap();
  const [draft, setDraft] = useState<string | null>(null);
  const [pickingIcon, setPickingIcon] = useState(false);
  const [openTodo, setOpenTodo] = useState<Todo | null>(null);
  // The to-do opened in place (double tap its title), like a Things to-do or a project's step.
  const [cardTodo, setCardTodo] = useState<string | null>(null);
  const [whenTodo, setWhenTodo] = useState<Todo | null>(null);
  const list = [...cards].sort((a, b) => a.position - b.position);
  const todos = folder ? allTodos.filter((t) => t.folder_id === folder.id && !t.done) : [];
  const areaEntries = listEntries({ cards: list, todos, steps: [], maintenance: [] });
  // Press and hold a project or a to-do, then drag, to put it somewhere else in its list
  // (like the Areas on Home). Projects and to-dos each move only within their own list.
  const { ref: projectRef, target: projectTarget } = useCardDrag<string>({
    place: (_id, _list, index) => index,
    onDrop(to) {
      const before = list.filter((c) => c.id !== to.id)[to.index]?.id ?? null;
      actions.placeCard(to.id, before, list);
    },
  });
  const { ref: todoRef, target: todoTarget } = useCardDrag<string>({
    place: (_id, _list, index) => index,
    onDrop(to) {
      const before = todos.filter((t) => t.id !== to.id)[to.index]?.id ?? null;
      actions.placeTodo(to.id, before, todos);
    },
  });
  const dragSlot = (drag: { height: number } | null) => drag && <div style={{ height: drag.height }} className="drop-slot rounded-lg" />;
  const projectsShown = list.filter((c) => c.id !== projectTarget?.id);
  const todosShown = todos.filter((t) => t.id !== todoTarget?.id);
  const menuIcon = (d: string) => (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
  return (
    <div>
      {/* Measured from Things on the Mac: a bigger cube, the emoji right before the name. */}
      <div className="flex items-center gap-2.5 px-1 lg:gap-[2px]">
        {/* Tap the icon (or ••• → Change Icon) to pick an emoji for the Area. */}
        <button
          type="button"
          disabled={!folder}
          aria-label={folder ? `Change the icon for ${folder.name}` : undefined}
          onClick={() => setPickingIcon(true)}
          className="flex shrink-0 items-center gap-1.5 lg:gap-[5px]"
          style={{ color: areaColor(folders, folder?.id) }}
        >
          {/* Like Things: the cube in the Area's color, then its emoji when it has one. */}
          <span className="flex w-8 justify-center lg:w-auto">
            <svg viewBox="0 0 24 24" className="size-6 lg:size-[35px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
              <path d="M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" />
              <path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" />
            </svg>
          </span>
          {folder?.emoji && (
            <>
              <span className="flex lg:hidden">
                <AreaIcon folder={folder} size={24} />
              </span>
              <span className="hidden lg:flex">
                <AreaIcon folder={folder} size={30} />
              </span>
            </>
          )}
        </button>
        {pickingIcon && folder && <EmojiSheet folder={folder} onClose={() => setPickingIcon(false)} onSave={(emoji) => actions.setFolderEmoji(folder.id, emoji)} />}
        {folder ? <AreaName folder={folder} draft={draft} setDraft={setDraft} /> : <h1 className="on-bg text-[30px] leading-10 font-semibold lg:text-[26px] lg:leading-9">No Area</h1>}
        <span className="flex-1" />
        {/* Group and sort and ••• More, like the other lists: the
            title is just the name now, and the Area's own actions sit at the bottom of More. */}
        {folder && draft === null && (
          <ListViewMenus
            list={areaKey}
            area
            onPrint={(withContent) => {
              if (!printList(folder.name, areaEntries, lv.view, facts, withContent, areaKey)) onToast("Allow pop-ups to print", () => {});
            }}
            onShare={() => shareArea(folder, list, todos, onToast)}
            onActivities={() => setActivities(true)}
            extraLabel={folder.name}
            extra={[
              { label: "Rename", icon: menuIcon("M4 20h4L19 9l-4-4L4 16zM14 6l4 4"), onClick: () => setDraft(folder.name) },
              { label: "Change Icon", icon: menuIcon("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14.5s1.3 1.5 3.5 1.5 3.5-1.5 3.5-1.5M9 9.5h.01M15 9.5h.01"), onClick: () => setPickingIcon(true) },
              ...deskMenu,
              ...(categoriesReady && (list.length || "category_ids" in folder) ? [{ label: "Add Categories", icon: <CategoryGlyph />, onClick: () => setCatsFor(true) }] : []),
              {
                label: "Delete Area",
                icon: menuIcon("M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"),
                onClick: () => {
                  const n = todos.length;
                  if (!confirm(`Delete the ${folder.name} Area? Its projects stay, with no Area.${n ? ` Its ${n} to-do${n === 1 ? "" : "s"} go too.` : ""}`)) return;
                  actions.deleteFolder(folder.id);
                  router.push(window.location.pathname);
                },
              },
            ]}
          />
        )}
      </div>
      {chips}
      <div className="mt-6 lg:mt-9">
        {lv.view.custom && (
          <GroupedList list={areaKey} entries={areaEntries} view={lv.view} items={items} folders={folders} onCheck={() => {}} onToast={onToast} />
        )}
        <div ref={projectRef} className={lv.view.custom ? "hidden" : ""}>
        <div data-column="area-projects">
        {list.map((c) => {
          const steps = stepsFor(items, c.id);
          const due = dueBits(c);
          const when = whenLabel(c);
          const on = picked.includes(c.id);
          const dragged = c.id === projectTarget?.id;
          return (
            <Fragment key={c.id}>
            {projectTarget && projectsShown[projectTarget.index]?.id === c.id && dragSlot(projectTarget)}
            <div
              data-card-id={c.id}
              className={`relative select-none [-webkit-touch-callout:none] ${dragged ? "hidden" : ""} ${selecting ? "pr-10" : ""} ${on ? "rounded-lg bg-accent-soft" : lit === c.id || paneIs(c.id) ? "rounded-lg bg-surface" : ""}`}
              onClickCapture={
                selecting
                  ? (e) => {
                      // While picking, a tap adds or removes the project instead of opening it.
                      e.preventDefault();
                      e.stopPropagation();
                      pick(c.id);
                    }
                  : undefined
              }
            >
            <SelectContext.Provider value={selecting ? null : (card) => pick(card.id)}>
            <SwipeWhen card={c}>
              <Link
                href={`/projects/${c.id}`}
                onClick={selecting ? undefined : (e) => tap(e, c.id, () => openProject(c.id), "project", paneSingle)}
                // A little tighter on a computer, like Things.
                // Measured from Things on the Mac: the circle close to the title.
                className="flex h-11 items-center gap-3.5 px-1 lg:h-[35px] lg:gap-[9px]"
              >
                <span className="flex w-8 shrink-0 justify-center lg:w-5 lg:[&_svg]:size-5">
                  <Pie fraction={steps.length ? steps.filter((s) => s.done).length / steps.length : 0} late={due?.tone === "late"} size={20} />
                </span>
                <RowMarks when={when} cardId={c.id} />
                <span className="on-bg min-w-0 truncate text-[17px] capitalize lg:text-[18px] lg:font-semibold">{c.title}</span>
                {/* How many steps are left, in a small square right after the title, like Things. */}
                {steps.some((s) => !s.done) && (
                  <CountSquare n={steps.filter((s) => !s.done).length} label={`${steps.filter((s) => !s.done).length} steps left`} />
                )}
                <span className="flex-1" />
                <CategoryLabels cardId={c.id} />
                <PrivateMark card={c} />
                {due?.tone === "late" && <DueLabel {...due} />}
              </Link>
            </SwipeWhen>
            </SelectContext.Provider>
              {selecting && (
                <span
                  aria-hidden
                  className={`absolute top-1/2 right-1.5 flex size-[22px] -translate-y-1/2 items-center justify-center rounded-pill border-2 text-[12px] font-semibold ${
                    on ? "border-accent bg-accent text-accent-ink" : "border-overlay"
                  }`}
                >
                  {on && "✓"}
                </span>
              )}
            </div>
            </Fragment>
          );
        })}
        {projectTarget && projectTarget.index >= projectsShown.length && dragSlot(projectTarget)}
        </div>
        </div>
        {folder && adding === "project" && (
          <InlineAddRow
            kind="project"
            onDone={(text) => {
              if (text) actions.createCard(text, "todo", folder.id, null, true);
              onAdded();
            }}
          />
        )}
        {(todos.length > 0 || adding === "todo") && list.length > 0 && !lv.view.custom && <div className="h-5" aria-hidden />}
        <div ref={todoRef} className={lv.view.custom ? "hidden" : ""}>
        <div data-column="area-todos">
        {todos.map((t) => (
          <Fragment key={t.id}>
          {todoTarget && todosShown[todoTarget.index]?.id === t.id && dragSlot(todoTarget)}
          <div data-card-id={t.id} data-row-menu={`todo:${t.id}`} className={`select-none [-webkit-touch-callout:none] ${t.id === todoTarget?.id ? "hidden" : ""}`}>
          {cardTodo === t.id ? (
            <TodoCard todo={t} onClose={() => setCardTodo(null)} onWhen={() => setWhenTodo(t)} onToast={onToast} />
          ) : (
          <SwipeRow onWhen={() => setWhenTodo(t)}>
            <div className={`flex h-11 items-center gap-3.5 rounded-lg px-1 lg:h-[35px] lg:gap-[9px] ${lit === t.id || paneIs(`${TODO_PANE}${t.id}`) ? "bg-surface" : ""}`}>
              <span className="flex w-8 shrink-0 justify-center lg:w-5">
                <button
                  type="button"
                  aria-label={`Check off ${t.title}`}
                  onClick={() => {
                    actions.updateTodo(t.id, { done: true });
                    onToast(`${t.title} done`, () => actions.updateTodo(t.id, { done: false }));
                  }}
                  className="size-[20px] rounded-xs border-2 border-overlay lg:size-[15px] lg:rounded-xs lg:border-[1.5px]"
                />
              </span>
              <button type="button" onClick={(e) => tap(e, t.id, () => (paneSingle ? openTodoPane(t.id) : setCardTodo(t.id)), "todo", paneSingle)} className="flex min-w-0 flex-1 items-center gap-2 self-stretch text-left">
                {/* Its ★ or day sits before the title, like Things. */}
                <span className="-mr-1 flex shrink-0 items-center gap-0.5 empty:hidden">
                  {t.when_on && <StepWhenTag iso={t.when_on} evening={!!t.when_evening} />}
                  {t.someday && <span className="shrink-0 text-[12px] font-semibold text-muted lg:text-[11px]">Someday</span>}
                  {todoBuys.some((b) => b.todo_id === t.id && !b.bought) && (
                    <span className={BUY_MARK} aria-label="Has things to buy">
                      $
                    </span>
                  )}
                </span>
                <span className="on-bg min-w-0 truncate text-[17px] lg:text-[18px]">{t.title}</span>
                {/* Its open sub-tasks in a small square, like a step's. */}
                {todoItems.some((x) => x.todo_id === t.id && !x.done) && (
                  <CountSquare
                    n={todoItems.filter((x) => x.todo_id === t.id && !x.done).length}
                    label={`${todoItems.filter((x) => x.todo_id === t.id && !x.done).length} sub-tasks left`}
                  />
                )}
                {t.notes && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" strokeWidth="2" strokeLinecap="round" aria-label="Has notes">
                    <path d="M6 3h9l4 4v14H6zM9 12h7M9 16h5" />
                  </svg>
                )}
                <span className="flex-1" />
              </button>
            </div>
          </SwipeRow>
          )}
          </div>
          </Fragment>
        ))}
        {todoTarget && todoTarget.index >= todosShown.length && dragSlot(todoTarget)}
        </div>
        </div>
        {folder && adding === "todo" && (
          <InlineAddRow
            kind="todo"
            onDone={(text) => {
              if (text) actions.createTodo(folder.id, text);
              onAdded();
            }}
          />
        )}
      </div>
      {selecting && (
        <PickTools
          cards={list.filter((c) => picked.includes(c.id))}
          areas={[]}
          folders={[...folders].sort((a, b) => a.position - b.position)}
          onDone={stopPicking}
          onToast={onToast}
        />
      )}
      {!lv.view.hideDone && folder && (
        <CompletedToday cards={allCards.filter((c) => c.folder_id === folder.id)} todos={allTodos.filter((t) => t.folder_id === folder.id)} folders={folders} onToast={onToast} />
      )}
      {activities && folder && <ListActivities title={folder.name} cards={allCards.filter((c) => c.folder_id === folder.id)} onClose={() => setActivities(false)} />}
      {catsFor && <CategoriesSheet cardIds={list.map((c) => c.id)} area={folder ?? undefined} onClose={() => setCatsFor(false)} />}
      {whenTodo && (
        <TodoWhenSheet todo={whenTodo} onClose={() => setWhenTodo(null)} onDone={onToast} />
      )}
      {openTodo && <TodoSheet todo={openTodo} onClose={() => setOpenTodo(null)} onToast={onToast} />}
    </div>
  );
}

/** An Area to-do opened in place, like a Things to-do: the box and
 *  the title (type to rename), Notes, and the small icons at the bottom right: When and Delete.
 *  Enter in the title, Escape or a tap outside closes it. */
/** A to-do opened up: its title and notes (saved as you leave each), its When day, and Delete. */
function TodoSheet({ todo, onClose, onToast }: { todo: Todo; onClose: () => void; onToast: (label: string, undo: () => void) => void }) {
  const { actions, todos } = useStore();
  const live = todos.find((t) => t.id === todo.id) ?? todo;
  const [title, setTitle] = useState(live.title);
  const [notes, setNotes] = useState(live.notes);
  const [when, setWhen] = useState(false);
  const field = "w-full rounded-lg bg-well px-3.5 py-3 text-[16px] outline-none placeholder:text-muted";
  // Escape or the close button can shut the sheet without a blur, so save what's typed then too.
  const close = () => {
    const patch: { title?: string; notes?: string } = {};
    if (title.trim() && title.trim() !== live.title) patch.title = title.trim();
    if (notes !== live.notes) patch.notes = notes;
    if (todos.some((t) => t.id === live.id) && Object.keys(patch).length) actions.updateTodo(live.id, patch);
    onClose();
  };
  return (
    <Sheet open onClose={close} title="To-do">
      <div className="flex flex-col gap-2.5 pt-1">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim() && title.trim() !== live.title && actions.updateTodo(live.id, { title: title.trim() })}
          aria-label="To-do"
          className={`${field} text-[17px] font-semibold`}
        />
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => notes !== live.notes && actions.updateTodo(live.id, { notes })}
          placeholder="Notes"
          rows={4}
          className={`${field} resize-none`}
        />
        <button type="button" onClick={() => setWhen(true)} className="flex min-h-[46px] items-center gap-3 rounded-lg bg-well px-3.5 text-left text-[16px] font-semibold">
          <StarGlyph className="size-[18px] text-yellow" />
          <span className="flex-1">When</span>
          <span className="text-muted">{live.when_on ? (live.when_on <= todayISO() ? "Today" : shortDate(live.when_on)) : "None"}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            if (!confirm(`Delete "${live.title}"?`)) return;
            actions.deleteTodo(live.id);
            onClose();
          }}
          className="mt-1 min-h-[46px] rounded-pill bg-well text-[16px] font-semibold text-err"
        >
          Delete To-do
        </button>
      </div>
      {when && (
        <TodoWhenSheet todo={live} onClose={() => setWhen(false)} onDone={onToast} />
      )}
    </Sheet>
  );
}

// ---------- Grouped lists (All projects, an Area, Anytime) ----------

type RowStyle = "home" | "area" | "all";

function Grouped({
  cards,
  items,
  folders,
  grouping,
  rowStyle,
  desk = "masonry",
}: {
  cards: Card[];
  items: Item[];
  folders: Folder[];
  grouping: Grouping;
  rowStyle: RowStyle;
  /** On a computer: groups side by side (an Area's Doing / Up next / On hold), or flowing
   * into two columns. */
  desk?: "side" | "masonry";
}) {
  let groups: { key: string; label: string; tone?: string; cards: Card[] }[];
  if (grouping === "status") {
    groups = ACTIVE.map((s) => ({
      key: s,
      label: GROUP[s as keyof typeof GROUP].label,
      tone: GROUP[s as keyof typeof GROUP].tone,
      cards: cards.filter((c) => c.status === s).sort(byPriorityThenPosition),
    }));
  } else if (grouping === "area") {
    groups = [...folders]
      .sort((a, b) => a.position - b.position)
      .map((f) => ({ key: f.id, label: f.name, tone: "text-muted", cards: cards.filter((c) => c.folder_id === f.id).sort(byStatusThenPriority) }));
    const loose = cards.filter((c) => !c.folder_id || !folders.some((f) => f.id === c.folder_id));
    groups.push({ key: "none", label: "No Area", tone: "text-muted", cards: loose.sort(byStatusThenPriority) });
  } else {
    const today = todayISO();
    const by = (fn: (c: Card) => boolean) => cards.filter(fn).sort(byDue);
    groups = [
      { key: "late", label: "Late", tone: "text-err", cards: by((c) => !!c.due_date && c.due_date < today) },
      { key: "week", label: "This week", tone: "text-warn", cards: by((c) => !!c.due_date && c.due_date >= today && daysFromToday(c.due_date) < 7) },
      { key: "month", label: "Next few weeks", tone: "text-ink", cards: by((c) => !!c.due_date && daysFromToday(c.due_date) >= 7 && daysFromToday(c.due_date) < 31) },
      { key: "later", label: "Later", tone: "text-ink", cards: by((c) => !!c.due_date && daysFromToday(c.due_date) >= 31) },
      { key: "none", label: "No date", tone: "text-muted", cards: cards.filter((c) => !c.due_date).sort(byStatusThenPriority) },
    ];
  }
  const nonEmpty = groups.filter((g) => g.cards.length);
  if (!nonEmpty.length) return <p className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-5 text-center text-muted">No active projects here.</p>;
  return (
    <div
      className={
        desk === "side"
          ? `lg:grid lg:items-start lg:gap-4 ${["lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3"][Math.min(nonEmpty.length, 3) - 1] ?? ""}`
          : "lg:columns-2 lg:gap-4"
      }
    >
      {nonEmpty.map((g) => (
        <div key={g.key} className="lg:break-inside-avoid">
          <GroupLabel label={g.label} count={g.cards.length} tone={g.tone} />
          <Rows cards={g.cards} items={items} folders={folders} rowStyle={grouping === "area" ? "area" : rowStyle} />
        </div>
      ))}
    </div>
  );
}

function Rows({
  cards,
  items,
  folders,
  rowStyle,
  action,
}: {
  cards: Card[];
  items: Item[];
  folders: Folder[];
  rowStyle: RowStyle;
  action?: (c: Card) => React.ReactNode;
}) {
  // An empty list is just a blank page.
  if (!cards.length) return null;
  return (
    <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
      {cards.map((c) => (
        <ProjectRow key={c.id} card={c} items={items} folders={folders} style={rowStyle} action={action?.(c)} />
      ))}
    </section>
  );
}

// ---------- One project row ----------

function ProjectRow({
  card,
  items,
  folders = [],
  style,
  action,
}: {
  card: Card;
  items: Item[];
  folders?: Folder[];
  style: RowStyle;
  action?: React.ReactNode;
}) {
  const router = useRouter();
  const { tap, lit } = useDoubleTap();
  const steps = stepsFor(items, card.id).sort((a, b) => a.position - b.position);
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  const due = dueBits(card);
  const fraction = card.status === "done" ? 1 : steps.length ? done / steps.length : 0;
  const folder = folders.find((f) => f.id === card.folder_id);
  const nextText =
    card.status === "done"
      ? `Finished ${card.completed_at ? shortDate(card.completed_at.slice(0, 10)) : ""}`
      : next
        ? style === "home"
          ? next.title
          : `Next: ${next.title}`
        : steps.length
          ? "All steps done"
          : "No steps yet";
  const home = style === "home";
  // A row with its own button (Someday's "→ Up next") keeps the button outside the link.
  if (action)
    return (
      <div className="flex items-center gap-3 pr-3.5">
        <ProjectRow card={card} items={items} folders={folders} style={style} />
        {action}
      </div>
    );
  const when = whenLabel(card);
  return (
    <SwipeWhen card={card}>
    <Link
      href={`/projects/${card.id}`}
      // On Home (the tablet's Area cards) one tap highlights and a double tap opens, like the phone Home.
      onClick={home ? (e) => tap(e, card.id, () => router.push(`/projects/${card.id}`), "project") : undefined}
      className={`flex min-w-0 flex-1 items-center gap-3 px-3.5 ${home ? "py-2" : "py-[11px]"} ${home && lit === card.id ? "bg-well" : ""}`}
    >
      <Pie fraction={fraction} late={due?.tone === "late"} done={card.status === "done"} size={home ? 22 : style === "all" ? 24 : 26} />
      <span className="min-w-0 flex-1">
        <span className={`block truncate capitalize ${home ? "text-[16px] font-semibold" : style === "area" ? "text-[17px] font-semibold" : "text-[16px] font-semibold"}`}>
          {card.title}
        </span>
        <span className="flex items-center gap-1.5 truncate text-[13px] text-muted">
          {style === "all" && (
            <>
              <span className="size-2 shrink-0 rounded-pill" style={{ background: areaColor(folders, card.folder_id) }} aria-hidden />
              <span className="shrink-0">{folder?.name ?? "No Area"} ·</span>
            </>
          )}
          {when && card.status !== "done" && <WhenTag label={when} />}
          <PrivateMark card={card} />
          {card.status !== "done" && <BuyMark cardId={card.id} />}
          <CategoryLabels cardId={card.id} max={1} />
          <span className="truncate">{nextText}</span>
        </span>
      </span>
      {home ? (
        due && <DueLabel {...due} />
      ) : (
        <span className="flex shrink-0 flex-col items-end gap-1">
          {due && <DueLabel {...due} />}
          <WhoBadge assignee={card.assignee} />
        </span>
      )}
    </Link>
    </SwipeWhen>
  );
}

/** The small yellow ★ Today / ☾ This Evening / day tag on a project row. */
function WhenTag({ label }: { label: string }) {
  const star = label === "Today";
  return (
    <span className={`flex shrink-0 items-center gap-0.5 font-semibold ${star ? "text-yellow" : label === "This Evening" ? "text-lavender" : "text-muted"}`}>
      {star ? "★" : label === "This Evening" ? "☾" : ""} {label} ·
    </span>
  );
}

// ---------- Logbook: finished projects by month ----------


// ---------- Today and Upcoming: projects and maintenance by date ----------


/** Checked-off to-dos in the Logbook (newest first, the latest 50): tap the box to bring one back. */
/** The computer's Logbook, like Things': what's done, newest first, under Today, Yesterday
 *  and then each month; a filled check (a circle for projects, a box for to-dos), the day it
 *  was done in gray, the title and its Area. The check brings one back (Undo); one tap picks a
 *  row, a double tap opens it. */
function DeskLogbook({ cards, todos, folders, onToast, heading }: { cards: Card[]; todos: Todo[]; folders: Folder[]; onToast: (label: string, undo: () => void) => void; heading?: string }) {
  const openProject = useOpenProject();
  const paneIs = usePaneIs();
  const paneSingle = usePaneSingle();
  const openTodoPane = useOpenTodoPane();
  const router = useRouter();
  const { actions } = useStore();
  const { tap, lit } = useDoubleTap();
  const today = todayISO();
  const yesterday = toISO(new Date(fromISO(today).getTime() - 86400000));
  const dayOf = (ts: string | null) => (ts ? toISO(new Date(ts)) : "");
  type Row = { id: string; day: string; at: string; el: React.ReactNode };
  const rows: Row[] = [
    ...cards.slice(0, 200).map((c) => ({ c, day: dayOf(c.completed_at) })).map(({ c, day }) => ({
      id: c.id,
      day,
      at: c.completed_at ?? "",
      el: (
        <Link
          key={c.id}
          href={`/projects/${c.id}`}
          onClick={(e) => tap(e, c.id, () => openProject(c.id), "project", paneSingle)}
          className={`flex h-11 items-center gap-[9px] rounded-sm px-1 lg:h-[35px] ${lit === c.id || paneIs(c.id) ? "bg-surface" : ""}`}
          draggable={false}
        >
          <span className="flex w-5 shrink-0 justify-center">
            <button
              type="button"
              aria-label={`Bring back ${c.title}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const was = c.status;
                actions.moveCard(c.id, "todo");
                onToast(`${c.title} back in Up next`, () => actions.moveCard(c.id, was));
              }}
              className="flex size-[18px] items-center justify-center rounded-pill bg-accent text-accent-ink"
            >
              <CheckGlyph />
            </button>
          </span>
          <LogDay day={day} />
          <span className="min-w-0 truncate text-[17px] text-muted lg:text-[18px] capitalize">{c.title}</span>
          <span className="shrink-0 truncate text-[14px] text-muted opacity-75">{folders.find((f) => f.id === c.folder_id)?.name}</span>
        </Link>
      ),
    })),
    ...todos.slice(0, 200).map((t) => ({ t, day: dayOf(t.completed_at) })).map(({ t, day }) => ({
      id: t.id,
      day,
      at: t.completed_at ?? "",
      el: (
        <div key={t.id} className={`flex h-11 items-center gap-[9px] rounded-sm px-1 lg:h-[35px] ${lit === t.id || paneIs(`${TODO_PANE}${t.id}`) ? "bg-surface" : ""}`}>
          <span className="flex w-5 shrink-0 justify-center">
            <button
              type="button"
              aria-label={`Bring back ${t.title}`}
              onClick={() => {
                actions.updateTodo(t.id, { done: false });
                onToast(`${t.title} back in its Area`, () => actions.updateTodo(t.id, { done: true }));
              }}
              className="flex size-[15px] items-center justify-center rounded-xs bg-accent text-accent-ink"
            >
              <CheckGlyph />
            </button>
          </span>
          <button
            type="button"
            data-row-menu={`todo:${t.id}`}
            onClick={(e) => tap(e, t.id, () => (paneSingle ? openTodoPane(t.id) : router.push(`/projects?l=area&f=${t.folder_id}`)), "todo", paneSingle)}
            className="flex min-w-0 flex-1 items-center gap-[9px] self-stretch text-left"
          >
            <LogDay day={day} />
            <span className="min-w-0 truncate text-[17px] text-muted lg:text-[18px]">{t.title}</span>
            <span className="shrink-0 truncate text-[14px] text-muted opacity-75">{folders.find((f) => f.id === t.folder_id)?.name}</span>
          </button>
        </div>
      ),
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const key = heading ?? (r.day === today ? "Today" : r.day === yesterday ? "Yesterday" : r.day ? fromISO(`${r.day.slice(0, 7)}-01`).toLocaleDateString("en-US", { month: "long", year: r.day.startsWith(today.slice(0, 4)) ? undefined : "numeric" }) : "Earlier");
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return (
    <div className="mt-2">
      {[...groups].map(([name, list]) => (
        <section key={name} className="mt-6">
          <h2 className="on-bg border-b border-line-soft pb-1 pl-1 text-[17px] font-semibold">{name}</h2>
          <div className="mt-1.5">{list.map((r) => r.el)}</div>
        </section>
      ))}
    </div>
  );
}

/** "Oct 22" in gray before a Logbook row's title, like Things. */
function LogDay({ day }: { day: string }) {
  return <span className="w-[52px] shrink-0 text-[13px] font-semibold text-muted tabular-nums">{day ? shortDate(day) : ""}</span>;
}

function CheckGlyph() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}


/** The plain Things rows the computer's lists share (Today, Upcoming, Anytime, Someday): a
 *  box for to-dos and steps (the step's project in gray), the circle for projects, a round
 *  check for Upkeep, and an Area header (cube, emoji, name over a hairline). One tap picks a
 *  row, a double tap opens it. */
function useDeskRows({ items, folders, onToast, onCheck }: { items: Item[]; folders: Folder[]; onToast: (label: string, undo: () => void) => void; onCheck: (m: MaintenanceItem) => void }) {
  const openProject = useOpenProject();
  const paneSingle = usePaneSingle();
  const openTodoPane = useOpenTodoPane();
  const openInPane = useOpenInPane();
  // What's open on the right stays highlighted, like a picked row.
  const paneIs = usePaneIs();
  const router = useRouter();
  const { actions, cards: allCards } = useStore();
  const { tap, lit } = useDoubleTap();
  // ••• More → Show details: each row's notes (and a project's next step) under its title.
  const details = useContext(DetailsContext);
  // Things' sizes: 44px rows and 17px text on a phone, 35px and 18px on a computer.
  const row = details ? "flex min-h-11 items-center gap-[9px] rounded-sm px-1 py-1 lg:min-h-[35px]" : "flex h-11 items-center gap-[9px] rounded-sm px-1 lg:h-[35px]";
  const title = "on-bg min-w-0 truncate text-[17px] lg:text-[18px]";
  const sub = (text: string) =>
    details && text.trim() ? <span className="block truncate text-[13.5px] leading-5 text-muted">{text.trim().split("\n")[0].replace(/[*_#`]+/g, "")}</span> : null;
  const box = (label: string, onClick: () => void) => (
    <span className="flex w-5 shrink-0 justify-center">
      <button type="button" aria-label={label} onClick={onClick} className="size-[15px] rounded-xs border-[1.5px] border-overlay" />
    </span>
  );
  const projectRow = (c: Card, opts: { someday?: boolean; date?: boolean } = {}) => {
    const st = stepsFor(items, c.id);
    const left = st.filter((x) => !x.done).length;
    const due = dueBits(c);
    return (
      <Link
        key={c.id}
        href={`/projects/${c.id}`}
        onClick={(e) => tap(e, c.id, () => openProject(c.id), "project", paneSingle)}
        className={`${row} ${lit === c.id || paneIs(c.id) ? "bg-surface" : ""}`}
        draggable={false}
      >
        <span className="flex w-5 shrink-0 justify-center [&_svg]:size-5">
          {opts.someday ? (
            // Someday, like Things: a dashed circle.
            <svg viewBox="0 0 20 20" className="size-5 text-overlay" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2.6 2.4" aria-hidden>
              <circle cx="10" cy="10" r="8.6" />
            </svg>
          ) : (
            <Pie fraction={st.length ? st.filter((x) => x.done).length / st.length : 0} late={due?.tone === "late"} size={20} />
          )}
        </span>
        <RowMarks when={opts.date ? null : whenLabel(c)} cardId={c.id} />
        {details ? (
          <span className="flex min-w-0 flex-col">
            <span className={`${title} font-semibold capitalize`}>{c.title}</span>
            {sub([st.find((x) => !x.done && !x.is_heading)?.title ? `Next: ${st.find((x) => !x.done && !x.is_heading)!.title}` : "", c.notes].filter(Boolean).join(" · "))}
          </span>
        ) : (
          <span className={`${title} font-semibold capitalize`}>{c.title}</span>
        )}
        {left > 0 && <CountSquare n={left} label={`${left} steps left`} />}
        <CategoryLabels cardId={c.id} />
        <span className="flex-1" />
        <PrivateMark card={c} />
        {due?.tone === "late" && <DueLabel {...due} />}
      </Link>
    );
  };
  const todoRow = (t: Todo) => (
    <div key={t.id} data-row-menu={`todo:${t.id}`} className={`${row} ${lit === t.id || paneIs(`${TODO_PANE}${t.id}`) ? "bg-surface" : ""}`}>
      {box(`Check off ${t.title}`, () => {
        actions.updateTodo(t.id, { done: true });
        onToast(`${t.title} done`, () => actions.updateTodo(t.id, { done: false }));
      })}
      <button
        type="button"
        onClick={(e) => tap(e, t.id, () => (paneSingle ? openTodoPane(t.id) : router.push(`/projects?l=area&f=${t.folder_id}`)), "todo", paneSingle)}
        className="flex min-w-0 flex-1 flex-col justify-center self-stretch text-left"
      >
        <span className={title}>{t.title}</span>
        {sub(t.notes)}
      </button>
    </div>
  );
  const stepRow = (s: Item) => {
    const card = allCards.find((c) => c.id === s.card_id);
    const href = `/projects/${s.card_id}/steps/${s.parent_id ?? s.id}`;
    return (
      <div key={s.id} data-row-menu={`step:${s.id}`} className={`${row} ${lit === s.id || paneIs(`${STEP_PANE}${s.id}`) ? "bg-surface" : ""}`}>
        {box(`Check off ${s.title}`, () => {
          actions.updateItem(s.id, { done: true });
          onToast(`${s.title} done`, () => actions.updateItem(s.id, { done: false }));
        })}
        <Link
          href={href}
          // In the two-pane lists one click opens the step on the right.
          onClick={(e) => tap(e, s.id, () => (paneSingle ? openInPane(`${STEP_PANE}${s.id}`) : router.push(href)), "step", paneSingle)}
          className="flex min-w-0 flex-1 items-baseline gap-2 self-stretch py-[6px]"
          draggable={false}
        >
          <span className={`${title} capitalize`}>{s.title}</span>
          {card && <span className="min-w-0 truncate text-[14px] text-muted capitalize">{card.title}</span>}
        </Link>
      </div>
    );
  };
  const maintRow = (m: MaintenanceItem, late = true) => (
    <div
      key={m.id}
      data-row-menu={`maint:${m.id}`}
      // One click anywhere on the row opens it on the right, and the open one stays
      // highlighted like a picked project.
      onClick={(e) => {
        if (!paneSingle || (e.target as HTMLElement).closest("button, a")) return;
        openInPane(`${MAINT_PANE}${m.id}`);
      }}
      className={`${row} ${paneSingle ? "cursor-pointer" : ""} ${paneIs(`${MAINT_PANE}${m.id}`) ? "bg-surface" : ""}`}
    >
      <span className="flex w-5 shrink-0 justify-center">
        <RingCheck label={`Check off ${m.title}`} size={18} onClick={() => onCheck(m)} />
      </span>
      <Link
        href={`/maintenance/${m.id}`}
        onClick={(e) => {
          if (!paneSingle) return;
          e.preventDefault();
          openInPane(`${MAINT_PANE}${m.id}`);
        }}
        className="flex min-w-0 flex-1 items-baseline gap-2 self-stretch py-[6px]"
      >
        <span className={`${title} capitalize`}>{m.title}</span>
        <span className="shrink-0 text-[14px] text-muted">Upkeep</span>
        {late && daysFromToday(m.next_due) < 0 && <span className="shrink-0 text-[14px] font-semibold text-err">{-daysFromToday(m.next_due)}d late</span>}
      </Link>
    </div>
  );
  const cube = (color: string) => (
    <svg viewBox="0 0 24 24" className="size-[22px] shrink-0" style={{ color }} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
      <path d="M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" />
      <path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" />
    </svg>
  );
  const header = (key: string, mark: React.ReactNode, name: string, href?: string) => (
    <div key={`h${key}`} className="mt-8 mb-1.5 flex items-center gap-2 border-b border-line-soft px-1 pb-2">
      {mark}
      {href ? (
        <Link href={href} className="on-bg text-[18px] font-semibold hover:underline">
          {name}
        </Link>
      ) : (
        <span className="on-bg text-[18px] font-semibold">{name}</span>
      )}
    </div>
  );
  const areaHeader = (f: Folder) =>
    header(f.id, <span className="flex items-center gap-1">{cube(areaColor(folders, f.id))}{f.emoji && <AreaIcon folder={f} size={20} />}</span>, f.name, `/projects?l=area&f=${f.id}`);
  return { projectRow, todoRow, stepRow, maintRow, header, areaHeader };
}

/** Today on a computer, like Things: what's in Today grouped under each Area's name, then
 *  Upkeep and This Evening. */
function DeskToday({
  cards,
  steps,
  todos,
  maintenance,
  items,
  folders,
  onCheck,
  onToast,
}: {
  cards: Card[];
  steps: Item[];
  todos: Todo[];
  maintenance: MaintenanceItem[];
  items: Item[];
  folders: Folder[];
  onCheck: (m: MaintenanceItem) => void;
  onToast: (label: string, undo: () => void) => void;
}) {
  const { cards: allCards } = useStore();
  const r = useDeskRows({ items, folders, onToast, onCheck });
  const today = todayISO();
  const evening = cards.filter((c) => isEvening(c, today) && (c.due_date ?? "9999") >= today);
  const day = cards.filter((c) => !evening.includes(c));
  const maint = maintenance.filter((m) => m.next_due && daysFromToday(m.next_due) <= 0);
  const folderOfStep = (s: Item) => allCards.find((c) => c.id === s.card_id)?.folder_id ?? null;
  return (
    <div className="mt-4">
      {[null, ...folders.map((f) => f.id)].map((fid) => {
        const t = todos.filter((x) => x.folder_id === fid);
        const st = steps.filter((x) => folderOfStep(x) === fid);
        const cs = day.filter((c) => (c.folder_id ?? null) === fid);
        if (!t.length && !st.length && !cs.length) return null;
        const f = folders.find((x) => x.id === fid);
        return (
          <div key={fid ?? "none"}>
            {f && r.areaHeader(f)}
            {t.map(r.todoRow)}
            {st.map(r.stepRow)}
            {cs.map((c) => r.projectRow(c))}
          </div>
        );
      })}
      {maint.length > 0 && (
        <div>
          {r.header("upkeep", <ListIcon list="maintenance" size={22} />, "Upkeep", "/maintenance")}
          {maint.map((m) => r.maintRow(m))}
        </div>
      )}
      {evening.length > 0 && (
        <div>
          {r.header("evening", <span className="text-[20px] leading-none text-lavender">☾</span>, "This Evening")}
          {evening.map((c) => r.projectRow(c))}
        </div>
      )}
    </div>
  );
}

/** Upcoming on a computer, like Things: each of the next seven days under its big date and
 *  name ("24 Tomorrow") with a hairline, even when empty, then each later month. Projects (by
 *  their day), Area to-dos and steps with a When day, and Upkeep (60 days out). */
function DeskUpcoming({
  person,
  cards,
  todos,
  maintenance,
  items,
  folders,
  onCheck,
  onToast,
}: {
  person: Person | null;
  cards: Card[];
  todos: Todo[];
  maintenance: MaintenanceItem[];
  items: Item[];
  folders: Folder[];
  onCheck: (m: MaintenanceItem) => void;
  onToast: (label: string, undo: () => void) => void;
}) {
  const r = useDeskRows({ items, folders, onToast, onCheck });
  const habitsOn = useHabitsOn();
  const choresOnDay = useChoresOn(person);
  const paneSingle = usePaneSingle();
  const openInPane = useOpenInPane();
  // A chore opens in the right pane in the two-pane lists, else on Upkeep's Chores tab.
  const openChore = (e: React.MouseEvent, id: string) => {
    if (!paneSingle) return;
    e.preventDefault();
    openInPane(`chore:${id}`);
  };
  const today = todayISO();
  const live = new Set(cards.map((c) => c.id));
  type Row = { date: string; el: React.ReactNode };
  const rows: Row[] = [
    ...cards.filter((c) => (cardDay(c, today) ?? "") > today).map((c) => ({ date: cardDay(c, today)!, el: r.projectRow(c, { date: true }) })),
    ...todos.filter((t) => !t.done && t.when_on && t.when_on > today).map((t) => ({ date: t.when_on!, el: r.todoRow(t) })),
    ...items
      .filter((i) => i.when_on && i.when_on > today && !i.done && !i.is_heading && live.has(i.card_id))
      .map((i) => ({ date: i.when_on!, el: r.stepRow(i) })),
    ...maintenance.filter((m) => m.next_due && m.next_due > today && daysFromToday(m.next_due) < 60).map((m) => ({ date: m.next_due, el: r.maintRow(m, false) })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const days = Array.from({ length: 7 }, (_, n) => {
    const d = fromISO(today);
    d.setDate(d.getDate() + n + 1);
    return toISO(d);
  });
  const lastDay = days[days.length - 1];
  const later = rows.filter((x) => x.date > lastDay);
  const months = [...new Set(later.map((x) => x.date.slice(0, 7)))];
  const dayHead = (big: string, label: string) => (
    <div className="mt-6 mb-1 flex items-baseline gap-2.5 px-1 first:mt-4 lg:mt-8 lg:mb-2 lg:first:mt-5">
      <span className="on-bg text-[28px] leading-none font-semibold tabular-nums lg:text-[30px]">{big}</span>
      <span className="text-[17px] font-semibold text-muted lg:text-[18px]">{label}</span>
      <span className="flex-1 self-start border-t border-line-soft" aria-hidden />
    </div>
  );
  return (
    <div className="mt-2">
      {days.map((iso, n) => {
        const d = fromISO(iso);
        return (
          <div key={iso} className="min-h-[60px] lg:min-h-[96px]">
            {dayHead(String(d.getDate()), n === 0 ? "Tomorrow" : d.toLocaleDateString("en-US", { weekday: "long" }))}
            {rows.filter((x) => x.date === iso).map((x, k) => <Fragment key={k}>{x.el}</Fragment>)}
            {habitsOn(iso).length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 py-1 text-[14px] text-muted">
                {habitsOn(iso).map((h) => (
                  <Link key={h.id} href={`/habits?h=${h.id}`} className="flex items-center gap-1.5 hover:text-ink">
                    <HabitIcon habit={h} size={14} />
                    {h.name}
                  </Link>
                ))}
              </div>
            )}
            {choresOnDay(iso).length > 0 && (
              // That day's chores, quietly, like its habits.
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 py-1 text-[14px] text-muted">
                {choresOnDay(iso).map((c) => (
                  <Link key={c.id} href={`/maintenance?view=chores&pane=chore:${c.id}`} onClick={(e) => openChore(e, c.id)} className="flex items-center gap-1.5 hover:text-ink">
                    <ChoreWho who={c.assignee} size={14} />
                    {c.title}
                  </Link>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {months.map((m) => {
        const d = fromISO(`${m}-01`);
        return (
          <div key={m}>
            {dayHead(d.toLocaleDateString("en-US", { month: "long" }), d.getFullYear() !== fromISO(today).getFullYear() ? String(d.getFullYear()) : "")}
            {later.filter((x) => x.date.startsWith(m)).map((x, k) => <Fragment key={k}>{x.el}</Fragment>)}
          </div>
        );
      })}
    </div>
  );
}

/** Anytime on a computer, like Things: each Area under its header with its open to-dos and
 *  projects, three at a time with "Show N more"; projects with no Area first. */
function DeskAnytime({
  cards,
  active,
  todos,
  items,
  folders,
  onToast,
}: {
  cards: Card[];
  /** Every active project, for Needs a next step at the bottom. */
  active: Card[];
  todos: Todo[];
  items: Item[];
  folders: Folder[];
  onToast: (label: string, undo: () => void) => void;
}) {
  const r = useDeskRows({ items, folders, onToast, onCheck: () => {} });
  const [open, setOpen] = useState<string[]>([]);
  const noStep = active.filter((c) => !stepsFor(items, c.id).some((s) => !s.done && !s.is_heading));
  return (
    <div className="mt-2">
      {[null, ...folders.map((f) => f.id)].map((fid) => {
        const f = folders.find((x) => x.id === fid);
        const els = [
          ...todos.filter((t) => !t.done && !t.someday && t.folder_id === fid && !(t.when_on && t.when_on > todayISO())).sort((a, b) => a.position - b.position).map(r.todoRow),
          ...cards.filter((c) => (c.folder_id ?? null) === fid).sort((a, b) => a.position - b.position).map((c) => r.projectRow(c)),
        ];
        if (!els.length) return null;
        const key = fid ?? "none";
        const all = open.includes(key);
        return (
          <div key={key}>
            {f ? r.areaHeader(f) : <div className="h-4" />}
            {all ? els : els.slice(0, 3)}
            {!all && els.length > 3 && (
              <button type="button" onClick={() => setOpen([...open, key])} className="mt-1 ml-1 h-8 text-[16px] font-semibold text-muted hover:text-ink">
                Show {els.length - 3} more
              </button>
            )}
          </div>
        );
      })}
      {/* Projects with no open step, moved here from the old Dashboard (2026-11-14, the owner's
          pick): Anytime is about what's ready to work on. */}
      {noStep.length > 0 && (
        <div>
          {r.header("nostep", <ListIcon list="anytime" size={22} />, "Needs a next step")}
          {(open.includes("nostep") ? noStep : noStep.slice(0, 5)).map((c) => r.projectRow(c))}
          {!open.includes("nostep") && noStep.length > 5 && (
            <button type="button" onClick={() => setOpen([...open, "nostep"])} className="mt-1 ml-1 h-8 text-[16px] font-semibold text-muted hover:text-ink">
              Show {noStep.length - 5} more
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Someday on a computer, like Things: plain rows with a dashed circle. */
function DeskSomeday({ cards, todos, items, folders, onToast }: { cards: Card[]; todos: Todo[]; items: Item[]; folders: Folder[]; onToast: (label: string, undo: () => void) => void }) {
  const r = useDeskRows({ items, folders, onToast, onCheck: () => {} });
  return (
    <div className="mt-5">
      {cards.map((c) => r.projectRow(c, { someday: true }))}
      {todos.map(r.todoRow)}
    </div>
  );
}


// ---------- Inbox: quick captures to file ----------


function capturedAt(ts: string) {
  const d = new Date(ts);
  const day = toISO(d);
  const days = daysFromToday(day);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (days === 0) return time;
  if (days === -1) return "Yesterday";
  if (days > -7) return d.toLocaleDateString("en-US", { weekday: "short" });
  return shortDate(day);
}

export function inboxMeta(i: InboxItem) {
  const who = i.sent_by ? (i.sent_by === OWNER_ID ? NAME1 : NAME2) : null;
  return [SOURCE[i.source]?.label ?? "Tagged", who, capturedAt(i.created_at), domainOf(i.url)].filter(Boolean).join(" · ");
}


/** New project from the Inbox opens it, with an Undo on its page that deletes it and puts the
 *  capture back in the Inbox. */
function useOpenNewFromInbox() {
  const { actions } = useStore();
  const router = useRouter();
  return (id: string, item: InboxItem) => {
    carryToast(`New project: ${item.title}`, () => {
      actions.deleteCard(id);
      actions.restoreInbox(item);
      router.push("/projects?l=inbox");
    });
    router.push(`/projects/${id}`);
  };
}



// ---------- The + menu (like Things) ----------

function PlusMenu({
  onClose,
  onPick,
  showInbox,
  showMoney,
  showPrivate,
  where,
}: {
  onClose: () => void;
  onPick: (k: "capture" | "project" | "private" | "area" | "expense" | "scan") => void;
  showInbox: boolean;
  /** Finance is there (both of us): adds Scan Receipt and New Expense. */
  showMoney: boolean;
  /** The private_projects migration is applied: adds New Private Project. */
  showPrivate: boolean;
  where: string | null;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const row = "flex w-full items-start gap-3.5 rounded-xl px-3 py-2.5 text-left active:bg-well";
  const items = [
    ...(showInbox
      ? [
          {
            k: "capture" as const,
            title: "New To-Do",
            sub: "Quickly add a to-do to your Inbox or an Area.",
            icon: <PlusIcon className="size-[22px] text-ink" />,
          },
        ]
      : []),
    {
      k: "project" as const,
      title: "New Project",
      sub: where ? `Set a goal in ${where}, then work toward it one step at a time.` : "Set a goal, then work toward it one step at a time.",
      icon: (
        <svg viewBox="0 0 24 24" className="size-[22px] text-blue" aria-hidden>
          <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M12 12V5.5A6.5 6.5 0 1 1 5.5 12z" fill="currentColor" />
        </svg>
      ),
    },
    ...(showPrivate
      ? [
          {
            k: "private" as const,
            title: "New Private Project",
            sub: "Only you will see it, like a surprise for the other one.",
            icon: <LockGlyph className="size-[22px] text-muted" />,
          },
        ]
      : []),
    {
      k: "area" as const,
      title: "New Area",
      sub: "Group projects by part of life, like House or Outdoors.",
      icon: (
        <svg viewBox="0 0 24 24" className="size-[22px] text-green" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
          <path d="M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" />
          <path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" />
        </svg>
      ),
    },
    ...(showMoney
      ? [
          {
            k: "scan" as const,
            title: "Scan Receipt",
            sub: "Take a photo; the store, total and date fill in.",
            icon: (
              <svg viewBox="0 0 24 24" className="size-[22px] text-green" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
                <path d="M8 9h8M8 12h8M8 15h5" />
              </svg>
            ),
          },
          {
            k: "expense" as const,
            title: "New Expense",
            sub: "Type in something you spent, with or without a receipt.",
            icon: (
              <svg viewBox="0 0 24 24" className="size-[22px] text-peach" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 2v20M17 6.5c0-1.9-2.2-3-5-3s-5 1.1-5 3.2c0 4.8 10 2.4 10 7.4 0 2.1-2.2 3.4-5 3.4s-5-1.2-5-3.2" />
              </svg>
            ),
          },
        ]
      : []),
  ];
  return (
    <>
      <div className="fixed inset-0 z-[35] bg-scrim" onClick={onClose} aria-hidden />
      <div
        role="menu"
        className="fixed right-4 bottom-[calc(var(--tabbar)+5.5rem)] left-4 z-40 mx-auto max-w-[400px] rounded-2xl border border-line-soft bg-surface p-2 shadow-pop md:right-8 md:bottom-28 md:left-auto md:w-[380px]"
      >
        {items.map((it) => (
          <button key={it.k} type="button" role="menuitem" className={row} onClick={() => onPick(it.k)}>
            <span className="flex size-7 shrink-0 items-center justify-center pt-0.5">{it.icon}</span>
            <span className="min-w-0">
              <span className="block text-[17px] font-semibold">{it.title}</span>
              <span className="block text-[15px] leading-snug text-muted">{it.sub}</span>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}


// ---------- New To-Do (like Things) ----------

/** The + menu's New To-Do, like Things: a card at the top with a checkbox title line, Notes,
 *  a When day and a link, and at the bottom where it goes (the Inbox, or an Area as a to-do)
 *  and Save. The Inbox takes the title, note and link; an Area to-do takes the title, notes
 *  and When day. */
function NewTodoCard({ defaultArea, onClose }: { defaultArea: string | null; onClose: () => void }) {
  const { folders, todosReady, actions } = useStore();
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [when, setWhen] = useState<string | null>(null);
  const [whenOpen, setWhenOpen] = useState(false);
  const [dest, setDest] = useState<string | null>(defaultArea);
  const area = folders.find((f) => f.id === dest);
  const cleanLink = link?.trim() ? (/^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`) : "";
  const save = () => {
    const t = title.trim() || cleanLink;
    if (!t) return;
    if (area) actions.createTodo(area.id, t, { notes, when_on: when });
    else actions.addInbox(t, notes, cleanLink || null);
    onClose();
  };
  const icon = "flex size-10 items-center justify-center rounded-pill text-muted active:bg-well";
  return (
    <Scrim onClose={onClose} className="own">
      <div
        role="dialog"
        aria-label="New To-Do"
        className="dialog absolute inset-x-2 top-[calc(env(safe-area-inset-top)+0.5rem)] mx-auto w-auto max-w-[560px]"
      >
        <div className="relative px-4 pt-4 pb-2">
          <button type="button" aria-label="Close" onClick={onClose} className="absolute top-3 right-3 flex size-10 items-center justify-center rounded-pill bg-well text-[18px] text-muted">
            ✕
          </button>
          <div className="flex items-center gap-3 pr-12">
            <span className="size-[20px] shrink-0 rounded-xs border-2 border-overlay" aria-hidden />
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && save()}
              placeholder="New To-Do"
              aria-label="New to-do"
              enterKeyHint="done"
              className="min-w-0 flex-1 bg-transparent py-1 text-[17px] outline-none placeholder:text-muted"
            />
          </div>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes"
            rows={4}
            className="mt-1 ml-8 block w-[calc(100%-2rem)] resize-none bg-transparent text-[16px] outline-none placeholder:text-muted"
          />
          {link !== null && (
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="Link"
              inputMode="url"
              autoCapitalize="off"
              aria-label="Link"
              className="mt-1 ml-8 block w-[calc(100%-2rem)] rounded-sm bg-well px-3 py-2 text-[15px] outline-none placeholder:text-muted"
            />
          )}
          <div className="mt-1 flex items-center justify-end gap-1">
            {when && (
              <button type="button" onClick={() => setWhenOpen(true)} className="mr-auto ml-7 flex h-8 items-center gap-1 rounded-pill bg-well px-2.5 text-[14px] font-semibold">
                <StarGlyph className="size-3.5 text-yellow" />
                {when <= todayISO() ? "Today" : shortDate(when)}
              </button>
            )}
            {area && (
              <button type="button" aria-label="When" onClick={() => setWhenOpen(true)} className={icon}>
                <ListIcon list="upcoming" size={22} />
              </button>
            )}
            {!area && (
              <button type="button" aria-label="Add a link" onClick={() => setLink(link === null ? "" : null)} className={icon}>
                <ExternalIcon className="size-5" />
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 bg-well px-3 py-2.5">
          {todosReady && folders.length > 0 ? (
            <PopMenu
              label="Where it goes"
              buttonClassName="flex h-10 min-w-0 items-center gap-2 rounded-pill px-2 text-[16px] font-semibold text-muted"
              items={[
                { label: "Inbox", checked: !area, icon: <ListIcon list="inbox" size={18} />, onClick: () => setDest(null) },
                ...folders.map((f) => ({ label: f.name, checked: area?.id === f.id, icon: <AreaIcon folder={f} size={18} />, onClick: () => setDest(f.id) })),
              ]}
            >
              {area ? <AreaIcon folder={area} size={20} /> : <ListIcon list="inbox" size={20} />}
              <span className="truncate">{area ? area.name : "Inbox"}</span>
              <ChevronDown className="size-3.5" />
            </PopMenu>
          ) : (
            <span className="flex h-10 items-center gap-2 px-2 text-[16px] font-semibold text-muted">
              <ListIcon list="inbox" size={20} /> Inbox
            </span>
          )}
          <span className="flex-1" />
          <button type="button" onClick={save} disabled={!title.trim() && !cleanLink} className="bg-accent hover:bg-accent-hover text-accent-ink h-11 rounded-md px-7 text-[17px] font-semibold">
            Save
          </button>
        </div>
      </div>
      {whenOpen && (
        // Taps on the When card's backdrop close only it, not this card (React events bubble through portals).
        <div onClick={(e) => e.stopPropagation()}>
          <DayWhenSheet name={title.trim() || "New To-Do"} value={when} onSet={setWhen} onClose={() => setWhenOpen(false)} />
        </div>
      )}
    </Scrim>
  );
}

// ---------- Capture to Inbox ----------

export function CaptureSheet({ onClose, onSave }: { onClose: () => void; onSave: (title: string, url: string, note: string) => void }) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const field = "w-full rounded-lg bg-well px-3.5 py-3 text-[16px] outline-none placeholder:text-muted";
  const cleanUrl = url.trim() && !/^https?:\/\//i.test(url.trim()) ? `https://${url.trim()}` : url.trim();
  return (
    <Sheet open onClose={onClose} title="Capture to Inbox">
      <form
        className="flex flex-col gap-2.5 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() || cleanUrl) onSave(title.trim() || cleanUrl, cleanUrl, note);
        }}
      >
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What is it?" className={field} enterKeyHint="done" />
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Link (optional)" inputMode="url" autoCapitalize="off" className={field} />
        <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" rows={2} className={`${field} resize-none`} />
        <button type="submit" disabled={!title.trim() && !cleanUrl} className="bg-accent hover:bg-accent-hover text-accent-ink mt-1 min-h-[50px] rounded-md text-[17px] font-semibold">
          Add to Inbox
        </button>
      </form>
    </Sheet>
  );
}


// ---------- All projects on a computer: a table ----------

const TABLE_COLS = "28px minmax(0,2.2fr) minmax(0,1fr) minmax(0,2fr) 90px 60px 110px";

function AllTable({
  cards,
  items,
  folders,
  grouping,
  onGrouping,
  onNew,
  spentOn,
}: {
  cards: Card[];
  items: Item[];
  folders: Folder[];
  grouping: Grouping;
  onGrouping: (g: Grouping) => void;
  onNew: () => void;
  spentOn: (cardId: string) => number;
}) {
  const today = todayISO();
  let groups: { key: string; label: string; tone: string; cards: Card[] }[];
  if (grouping === "status")
    groups = ACTIVE.map((st) => ({ key: st, label: GROUP[st as keyof typeof GROUP].label, tone: GROUP[st as keyof typeof GROUP].tone, cards: cards.filter((c) => c.status === st).sort(byPriorityThenPosition) }));
  else if (grouping === "area") {
    groups = [...folders]
      .sort((a, b) => a.position - b.position)
      .map((f) => ({ key: f.id, label: f.name, tone: "text-muted", cards: cards.filter((c) => c.folder_id === f.id).sort(byStatusThenPriority) }));
    groups.push({ key: "none", label: "No Area", tone: "text-muted", cards: cards.filter((c) => !c.folder_id || !folders.some((f) => f.id === c.folder_id)) });
  } else {
    const by = (fn: (c: Card) => boolean) => cards.filter(fn).sort(byDue);
    groups = [
      { key: "late", label: "Late", tone: "text-err", cards: by((c) => !!c.due_date && c.due_date < today) },
      { key: "week", label: "This week", tone: "text-warn", cards: by((c) => !!c.due_date && c.due_date >= today && daysFromToday(c.due_date) < 7) },
      { key: "later", label: "Later", tone: "text-ink", cards: by((c) => !!c.due_date && daysFromToday(c.due_date) >= 7) },
      { key: "none", label: "No date", tone: "text-muted", cards: cards.filter((c) => !c.due_date) },
    ];
  }
  return (
    <>
      <div className="flex items-center gap-4">
        <h1 className="on-bg text-[28px] leading-9 font-semibold lg:text-[26px]">All projects</h1>
        <span className="on-bg-muted text-[17px] font-semibold text-muted">{cards.length}</span>
        <span className="flex-1" />
        <IosSegmented
          className="w-[320px]"
          label="Group projects"
          value={grouping}
          options={[
            ["status", "By status"],
            ["area", "By area"],
            ["due", "By due date"],
          ]}
          onChange={onGrouping}
        />
        <button type="button" data-shortcut="new" onClick={onNew} className="bg-accent hover:bg-accent-hover text-accent-ink h-9 rounded-md px-4 text-[14px] font-semibold">
          + New project
        </button>
      </div>
      <div className="mt-5 grid items-center gap-3 px-3.5 text-[12px] font-semibold tracking-[0.4px] text-muted" style={{ gridTemplateColumns: TABLE_COLS }}>
        <span />
        <span>PROJECT</span>
        <span>AREA</span>
        <span>NEXT STEP</span>
        <span>DUE</span>
        <span>WHO</span>
        <span className="text-right">SPENT</span>
      </div>
      {groups
        .filter((g) => g.cards.length)
        .map((g) => (
          <div key={g.key}>
            <GroupLabel label={`${g.label} · ${g.cards.length}`} tone={g.tone} />
            <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
              {g.cards.map((c) => {
                const steps = stepsFor(items, c.id).sort((a, b) => a.position - b.position);
                const next = steps.find((x) => !x.done);
                const due = dueBits(c);
                const folder = folders.find((f) => f.id === c.folder_id);
                const spent = spentOn(c.id);
                return (
                  <Link key={c.id} href={`/projects/${c.id}`} className="grid min-h-[46px] items-center gap-3 px-3.5 hover:bg-well/50" style={{ gridTemplateColumns: TABLE_COLS }}>
                    <Pie fraction={steps.length ? steps.filter((x) => x.done).length / steps.length : 0} late={due?.tone === "late"} />
                    <span className="truncate text-[15px] font-semibold capitalize">{c.title}</span>
                    <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
                      <span className="size-2 shrink-0 rounded-pill" style={{ background: areaColor(folders, c.folder_id) }} />
                      <span className="truncate">{folder?.name ?? "No Area"}</span>
                    </span>
                    <span className="truncate text-[13px] text-muted">{next?.title ?? (steps.length ? "All steps done" : "—")}</span>
                    <span>{due ? <DueLabel {...due} /> : <span className="text-[13px] text-muted">—</span>}</span>
                    <span className="flex">{c.assignee ? <WhoBadge assignee={c.assignee} /> : <span className="text-[13px] text-muted">—</span>}</span>
                    <span className="text-right text-[13px] text-muted tabular-nums">
                      {spent > 0 || c.budget ? `${money(Math.round(spent))}${c.budget ? ` / ${money(c.budget)}` : ""}` : "—"}
                    </span>
                  </Link>
                );
              })}
            </section>
          </div>
        ))}
    </>
  );
}

// ---------- Inbox on a computer: the list on the left, the picked item on the right ----------

/** One Inbox capture opened: where it came from, its link, Notes and File to (in place on a phone, in the pane on a computer). */
function InboxCaptureBody({ it, onClose, onToast, large }: { it: InboxItem; onClose: () => void; onToast: (label: string, undo: () => void) => void; large?: boolean }) {
  const { cards, items, folders, actions } = useStore();
  const openNewFromInbox = useOpenNewFromInbox();
  const active = cards.filter((c) => !c.archived_at && ACTIVE.includes(c.status));
  const quiet = large ? "h-10 rounded-md bg-well px-3.5 text-[14px] font-semibold" : "h-8 rounded-pill bg-well px-3 text-[13px] font-semibold";
  const site = it.url ? domainOf(it.url) : null;
  const guesses = bestGuesses(it, active, items, 2);
  const guessArea = folders.find((f) => f.id === guesses[0]?.folder_id);
  function file(card: Card) {
    const stepId = actions.inboxToStep(it.id, card.id);
    onClose();
    onToast(`Added to ${card.title}`, () => {
      if (stepId) actions.deleteItem(stepId);
      actions.restoreInbox(it);
    });
  }
  function toss(label: string) {
    actions.tossInbox(it.id);
    onClose();
    onToast(label, () => actions.restoreInbox(it));
  }
  return (
    <>
      <div className="flex items-center gap-[9px]">
        <span className="flex w-5 shrink-0 justify-center">
          <button type="button" aria-label={`Done with ${it.title}`} onClick={() => toss(`${it.title} done`)} className="size-[15px] rounded-xs border-[1.5px] border-overlay" />
        </span>
        <span className={`min-w-0 flex-1 font-semibold ${large ? "pr-20 text-[26px] leading-tight" : "truncate text-[18px]"}`}>{it.title}</span>
        {!large && (
          <button type="button" aria-label="Close" onClick={onClose} className="text-[13px] font-semibold text-muted hover:text-ink">
            Close
          </button>
        )}
      </div>
      <div className="pl-[29px]">
        <p className={`text-[13px] text-muted ${large ? "mt-2" : "mt-1"}`}>{inboxMeta(it)}</p>
        {it.url &&
          (large ? (
            <a href={it.url} target="_blank" rel="noopener noreferrer" className="bg-surface border border-line-soft mt-3 flex items-center gap-2 rounded-lg px-3.5 py-3">
              <span className="min-w-0 flex-1 truncate">{it.url.replace(/^https?:\/\//, "")}</span>
              <span className="shrink-0 font-semibold text-accent">Open ↗</span>
            </a>
          ) : (
            <a href={it.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[14px] font-semibold text-accent">
              Open {site ?? "link"} ›
            </a>
          ))}
        {large && <div className="mt-4 text-[12px] font-semibold tracking-[0.5px] text-muted uppercase">Notes</div>}
        <textarea
          key={it.id}
          defaultValue={it.note}
          onBlur={(e) => e.target.value !== it.note && actions.updateInbox(it.id, { note: e.target.value })}
          placeholder={large ? "Add notes" : "Notes"}
          rows={large ? 3 : 2}
          className="mt-1.5 w-full resize-none bg-transparent text-[15px] outline-none placeholder:text-muted"
        />
        <div className={large ? "mt-3 flex max-w-[460px] flex-col gap-2" : "mt-1 flex flex-wrap items-center gap-1.5"}>
          <span className="mr-1 text-[12px] font-semibold tracking-[0.5px] text-muted uppercase">File to</span>
          {guesses.map((g, n) => (
            <button
              key={g.id}
              type="button"
              onClick={() => file(g)}
              className={`${n === 0 ? `bg-accent hover:bg-accent-hover text-accent-ink font-semibold ${large ? "h-10 rounded-md px-3.5 text-[14px]" : "h-8 rounded-md px-3 text-[13px]"}` : quiet} capitalize ${large ? "flex items-center text-left" : ""}`}
            >
              {g.title}
              {large && n === 0 && <span className="ml-auto text-[12.5px] opacity-75 normal-case">Best guess</span>}
            </button>
          ))}
          <PopMenu
            label="Pick another project"
            buttonClassName={`${quiet} ${large ? "w-full text-left" : ""}`}
            items={active
              .slice()
              .sort((x, y) => x.title.localeCompare(y.title))
              .map((c) => ({ label: c.title, onClick: () => file(c) }))}
          >
            Pick another…
          </PopMenu>
          <button
            type="button"
            onClick={() => {
              const id = actions.inboxToCard(it.id, "todo", guessArea?.id ?? null);
              if (id) openNewFromInbox(id, it);
            }}
            className={`${quiet} ${large ? "text-left" : ""}`}
          >
            New project{guessArea ? ` in ${guessArea.name}` : ""}
          </button>
          <button
            type="button"
            onClick={() => {
              const cardId = actions.inboxToCard(it.id, "someday");
              onClose();
              onToast("Moved to Someday", () => {
                if (cardId) actions.deleteCard(cardId);
                actions.restoreInbox(it);
              });
            }}
            className={`${quiet} ${large ? "text-left" : ""}`}
          >
            Someday
          </button>
          <button type="button" onClick={() => toss(`Tossed “${it.title}”`)} className={`bg-err-soft font-semibold text-err ${large ? "h-10 rounded-md px-3.5 text-[14px]" : "h-8 rounded-pill px-3 text-[13px]"}`}>
            Toss
          </button>
        </div>
      </div>
    </>
  );
}

/** An Inbox capture in the pane beside the Inbox (computer). */
export function InboxCapturePane({ id }: { id: string }) {
  const { inbox } = useStore();
  const close = useClosePane();
  const [toast, showToast] = useUndoToast("bottom-20");
  const it = inbox.find((x) => x.id === id);
  return (
    <div className="px-8 pt-[34px] pb-24">
      {it ? <InboxCaptureBody it={it} onClose={close} onToast={showToast} large /> : <p className="pt-2 text-muted">This capture was filed or tossed.</p>}
      {toast}
    </div>
  );
}

function InboxDesk() {
  const { inbox, actions } = useStore();
  const { tap, lit, setLit } = useDoubleTap();
  const [opened, setOpened] = useState<string | null>(null);
  const [toast, showToast] = useUndoToast("bottom-20");
  const desktop = useIsDesktop();
  const router = useRouter();
  const params = useSearchParams();
  const pane = params.get("pane");
  const inPane = pane?.startsWith(INBOX_PANE) ? pane.slice(INBOX_PANE.length) : null;
  useEffect(() => {
    if (!opened) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector('[role="menu"]') && setOpened(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [opened]);

  // Group and sort for the Inbox (2026-11-12): Custom (newest at the top, as captured), by the
  // day it came in, or none; sorted by when it came in or by title.
  const lv = useListView("inbox");
  const [activities, setActivities] = useState(false);
  const sortedInbox =
    lv.view.sort === "title"
      ? [...inbox].sort((a, b) => a.title.localeCompare(b.title))
      : lv.view.sort === "created"
        ? [...inbox].sort((a, b) => a.created_at.localeCompare(b.created_at))
        : inbox;
  const dayLabel = (ts: string) => {
    const n = -daysFromToday(toISO(new Date(ts)));
    return n <= 0 ? "Today" : n === 1 ? "Yesterday" : n < 7 ? "This week" : new Date(ts).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  };
  const byDay = lv.view.group === "created";
  // Things' Inbox: the icon and title, then plain rows. The box
  // marks one done (it leaves the Inbox, with Undo); one tap picks a row, a double tap opens it
  // with its note, link and where to file it: in the pane on a computer (2026-11-12), in place on a phone.
  function open(id: string) {
    setLit(null);
    if (desktop) {
      const q = new URLSearchParams(params.toString());
      q.set("pane", `${INBOX_PANE}${id}`);
      router.push(`${location.pathname}?${q}`, { scroll: false });
    } else setOpened(id);
  }

  return (
    <>
      <PageTitle
        title="Inbox"
        icon="inbox"
        right={
          <ListViewMenus
            list="inbox"
            groupChoices={["custom", "created", "none"]}
            sortChoices={["custom", "created", "title"]}
            onPrint={(withContent) => {
              if (!printInbox(sortedInbox, withContent)) showToast("Allow pop-ups to print", () => {});
            }}
            onShare={() => shareText("Inbox", sortedInbox.map((it) => `• ${it.title}${it.url ? ` ${it.url}` : ""}`), showToast)}
            onActivities={() => setActivities(true)}
          />
        }
      />
      {activities && (
        <Sheet open onClose={() => setActivities(false)} title="Inbox activity">
          {inbox.length === 0 ? (
            <p className="px-1 py-4 text-[14px] text-muted">Nothing has come in.</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {[...inbox]
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .map((it) => (
                  <li key={it.id} className="flex items-baseline gap-2.5 py-2 text-[14px]">
                    <span className="min-w-0 flex-1 truncate">
                      <span className="text-muted">Added </span>
                      {it.title}
                    </span>
                    <span className="shrink-0 text-[12px] font-semibold text-muted">{capturedAt(it.created_at)}</span>
                  </li>
                ))}
            </ul>
          )}
        </Sheet>
      )}
      <div className="mt-5">
        {sortedInbox.map((it, i) => {
          const site = it.url ? domainOf(it.url) : null;
          const head = byDay && (i === 0 || dayLabel(sortedInbox[i - 1].created_at) !== dayLabel(it.created_at)) && (
            <div key={`h${it.id}`} className="on-bg mt-4 mb-1 border-b border-line-soft px-1 pb-1 text-[14px] font-semibold first:mt-0">
              {dayLabel(it.created_at)}
            </div>
          );
          const row = (() => {
          if (opened === it.id && !desktop)
            return (
              <div key={it.id} className="bg-surface border border-line-soft shadow-raised my-2 rounded-lg px-3 pt-2.5 pb-3">
                <InboxCaptureBody it={it} onClose={() => setOpened(null)} onToast={showToast} />
              </div>
            );
          return (
            <div key={it.id} data-row-menu={`capture:${it.id}`} className={`flex h-11 items-center gap-[9px] rounded-sm px-1 lg:h-[35px] ${lit === it.id || inPane === it.id ? "bg-surface" : ""}`}>
              <span className="flex w-5 shrink-0 justify-center">
                <button
                  type="button"
                  aria-label={`Done with ${it.title}`}
                  onClick={() => {
                    actions.tossInbox(it.id);
                    showToast(`${it.title} done`, () => actions.restoreInbox(it));
                  }}
                  className="size-[15px] rounded-xs border-[1.5px] border-overlay"
                />
              </span>
              <button type="button" onClick={(e) => tap(e, it.id, () => open(it.id), undefined, desktop)} className="flex min-w-0 flex-1 items-center gap-2 self-stretch text-left">
                <span className="on-bg min-w-0 truncate text-[17px] lg:text-[18px]">{it.title}</span>
                {(it.note || it.url) && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" strokeWidth="2" strokeLinecap="round" aria-label="Has a note or link" className="shrink-0">
                    <path d="M6 3h9l4 4v14H6zM9 12h7M9 16h5" />
                  </svg>
                )}
                <span className="flex-1" />
                <span className="shrink-0 text-[13px] text-muted">
                  {/* The site only on a computer; a phone has room for the time. */}
                  {site && <span className="hidden lg:inline">{site} · </span>}
                  {capturedAt(it.created_at)}
                </span>
              </button>
            </div>
          );
          })();
          return head ? (
            <Fragment key={it.id}>
              {head}
              {row}
            </Fragment>
          ) : (
            row
          );
        })}
      </div>
      {toast}
    </>
  );
}


// ---------- Group and sort ----------

/** One row of a list for Group and sort and for Print: a project, Area to-do, step or Upkeep item. */
type Entry =
  | { kind: "project"; id: string; card: Card }
  | { kind: "todo"; id: string; todo: Todo }
  | { kind: "step"; id: string; step: Item }
  | { kind: "upkeep"; id: string; maint: MaintenanceItem };

/** What a list holds, the same things its own layout shows. */
function listEntries(src: { cards: Card[]; todos: Todo[]; steps: Item[]; maintenance: MaintenanceItem[] }): Entry[] {
  return [
    ...src.todos.map((t) => ({ kind: "todo" as const, id: t.id, todo: t })),
    ...src.steps.map((s) => ({ kind: "step" as const, id: s.id, step: s })),
    ...src.cards.map((c) => ({ kind: "project" as const, id: c.id, card: c })),
    ...src.maintenance.map((m) => ({ kind: "upkeep" as const, id: m.id, maint: m })),
  ];
}

function useEntryFacts() {
  const { cards: allCards, folders, categories, cardCategories, items } = useStore();
  const today = todayISO();
  const cardOf = (e: Entry) => (e.kind === "project" ? e.card : e.kind === "step" ? allCards.find((c) => c.id === e.step.card_id) : undefined);
  const title = (e: Entry) => (e.kind === "project" ? e.card.title : e.kind === "todo" ? e.todo.title : e.kind === "step" ? e.step.title : e.maint.title);
  const folderId = (e: Entry) => (e.kind === "todo" ? e.todo.folder_id : e.kind === "upkeep" ? "upkeep" : cardOf(e)?.folder_id ?? null);
  const date = (e: Entry): string | null =>
    e.kind === "project"
      ? e.card.status === "done"
        ? e.card.completed_at?.slice(0, 10) ?? null
        : cardDay(e.card, today) ?? e.card.due_date
      : e.kind === "todo"
        ? e.todo.done
          ? e.todo.completed_at?.slice(0, 10) ?? null
          : e.todo.when_on
        : e.kind === "step"
          ? e.step.when_on ?? null
          : e.maint.next_due;
  const created = (e: Entry) => (e.kind === "project" ? e.card.created_at : e.kind === "todo" ? e.todo.created_at ?? "" : cardOf(e)?.created_at ?? "");
  const modified = (e: Entry) => (e.kind === "project" ? e.card.updated_at ?? e.card.created_at : e.kind === "todo" ? e.todo.completed_at ?? e.todo.created_at ?? "" : created(e));
  const cats = (e: Entry) => {
    const c = cardOf(e);
    if (!c) return [] as string[];
    const ids = cardCategories.filter((l) => l.card_id === c.id).map((l) => l.category_id);
    return categories.filter((k) => ids.includes(k.id)).map((k) => k.name);
  };
  const prio = (e: Entry) => {
    const c = cardOf(e);
    return c ? priorityRank(c) : 3;
  };
  const done = (e: Entry) => (e.kind === "project" ? e.card.status === "done" : e.kind === "todo" ? e.todo.done : e.kind === "step" ? e.step.done : false);
  const listOf = (e: Entry) => {
    if (e.kind === "upkeep") return "Upkeep";
    if (done(e)) return "Logbook";
    const d = date(e);
    if (d && d <= today) return "Today";
    if (d) return "Upcoming";
    if ((e.kind === "project" && e.card.status === "someday") || (e.kind === "todo" && e.todo.someday)) return "Someday";
    return "Anytime";
  };
  const notes = (e: Entry) => (e.kind === "project" ? e.card.notes : e.kind === "todo" ? e.todo.notes : e.kind === "step" ? e.step.details : e.maint.notes ?? "");
  const stepsOf = (e: Entry) => (e.kind === "project" ? stepsFor(items, e.card.id).filter((s) => !s.is_heading) : e.kind === "step" ? items.filter((s) => s.parent_id === e.step.id) : []);
  return { folders, title, folderId, date, created, modified, cats, prio, done, listOf, notes, stepsOf, cardOf, today };
}
type Facts = ReturnType<typeof useEntryFacts>;

/** Sorts the entries and splits them into titled groups, as the view asks. */
function groupEntries(entries: Entry[], v: ListView, f: Facts, list: string): { key: string; label: string; entries: Entry[] }[] {
  // Order only on Today and Upcoming; the rest read oldest first (the Logbook newest first).
  const dir = (ORDER_LISTS.includes(list) ? v.order : list === "logbook" ? "desc" : "asc") === "desc" ? -1 : 1;
  // Custom: the list's own grouping, and its own order.
  const grp: GroupBy = v.group === "custom" ? nativeGroup(list) : v.group;
  const cmpStr = (a: string, b: string) => (a === b ? 0 : !a ? 1 : !b ? -1 : a.localeCompare(b) * dir);
  const sortKey: Record<Exclude<SortBy, "custom">, (e: Entry) => string> = {
    date: (e) => f.date(e) ?? "",
    created: f.created,
    modified: f.modified,
    title: (e) => f.title(e).toLowerCase(),
    category: (e) => f.cats(e)[0]?.toLowerCase() ?? "",
    priority: (e) => String(f.prio(e)),
  };
  const sorted =
    v.sort === "custom" ? [...entries] : [...entries].sort((a, b) => cmpStr(sortKey[v.sort as Exclude<SortBy, "custom">](a), sortKey[v.sort as Exclude<SortBy, "custom">](b)) || f.title(a).localeCompare(f.title(b)));
  if (grp === "none") return [{ key: "all", label: "", entries: sorted }];
  const day = (d: string | null) => {
    if (!d) return { key: "~", label: "No date" };
    const n = daysFromToday(d);
    if (n < 0) return { key: `0${d}`, label: v.order === "desc" ? fromISO(d).toLocaleDateString("en-US", { month: "long", day: "numeric" }) : "Late" };
    if (n === 0) return { key: "1", label: "Today" };
    if (n === 1) return { key: "2", label: "Tomorrow" };
    if (n < 7) return { key: `3${d}`, label: fromISO(d).toLocaleDateString("en-US", { weekday: "long" }) };
    return { key: `4${d.slice(0, 7)}`, label: fromISO(d).toLocaleDateString("en-US", { month: "long", year: d.slice(0, 4) === f.today.slice(0, 4) ? undefined : "numeric" }) };
  };
  const createdGroup = (ts: string) => {
    if (!ts) return { key: "~", label: "Unknown" };
    const d = ts.slice(0, 10);
    const n = -daysFromToday(d);
    if (n <= 0) return { key: "0", label: "Today" };
    if (n === 1) return { key: "1", label: "Yesterday" };
    if (n < 7) return { key: "2", label: "This week" };
    return { key: `3${String(9999999 - Number(d.replace(/-/g, "").slice(0, 6)))}`, label: fromISO(`${d.slice(0, 7)}-01`).toLocaleDateString("en-US", { month: "long", year: "numeric" }) };
  };
  const LIST_ORDER = ["Today", "Upcoming", "Anytime", "Someday", "Upkeep", "Logbook"];
  const groupOf = (e: Entry): { key: string; label: string } => {
    switch (grp) {
      case "kind":
        return e.kind === "project" ? { key: "0", label: "Projects" } : { key: "1", label: "To-dos" };
      case "list": {
        const l = f.listOf(e);
        return { key: String(LIST_ORDER.indexOf(l)), label: l };
      }
      case "area": {
        const id = f.folderId(e);
        if (id === "upkeep") return { key: "~upkeep", label: "Upkeep" };
        const i = f.folders.findIndex((x) => x.id === id);
        return i < 0 ? { key: "!", label: "No Area" } : { key: String(i).padStart(4, "0"), label: f.folders[i].name };
      }
      case "date":
        return day(f.date(e));
      case "created":
        return createdGroup(f.created(e));
      case "category": {
        const c = f.cats(e)[0];
        return c ? { key: c.toLowerCase(), label: c } : { key: "~", label: "No category" };
      }
      case "priority": {
        const p = f.prio(e);
        return { key: String(p), label: ["High", "Medium", "Low", "No priority"][p] ?? "No priority" };
      }
      default:
        return { key: "all", label: "" };
    }
  };
  const map = new Map<string, { key: string; label: string; entries: Entry[] }>();
  for (const e of sorted) {
    const g = groupOf(e);
    if (!map.has(g.key)) map.set(g.key, { ...g, entries: [] });
    map.get(g.key)!.entries.push(e);
  }
  // Groups keep a fixed order (date and created follow Order; the rest read top to bottom).
  return [...map.values()].sort((a, b) => (a.key.startsWith("~") ? 1 : b.key.startsWith("~") ? -1 : a.key.localeCompare(b.key) * (grp === "date" ? dir : 1)));
}

/** A list drawn by its Group and sort choice instead of its own layout. */
function GroupedList({
  list,
  entries,
  view: v,
  items,
  folders,
  onCheck,
  onToast,
}: {
  list: string;
  entries: Entry[];
  view: ListView;
  items: Item[];
  folders: Folder[];
  onCheck: (m: MaintenanceItem) => void;
  onToast: (label: string, undo: () => void) => void;
}) {
  const r = useDeskRows({ items, folders, onToast, onCheck });
  const f = useEntryFacts();
  const rowOf = (e: Entry) =>
    e.kind === "project" ? r.projectRow(e.card, { date: v.group === "date" || (v.group === "custom" && nativeGroup(list) === "date") }) : e.kind === "todo" ? r.todoRow(e.todo) : e.kind === "step" ? r.stepRow(e.step) : r.maintRow(e.maint);
  return (
    <div className="mt-2">
      {groupEntries(entries, v, f, list).map((g) => (
        <div key={g.key}>
          {g.label ? r.header(g.key, null, g.label) : <div className="h-3" />}
          {g.entries.map(rowOf)}
        </div>
      ))}
    </div>
  );
}

/** Completed (Hide completed off): what got finished today, under the list. */
function CompletedToday({ cards, todos, folders, onToast }: { cards: Card[]; todos: Todo[]; folders: Folder[]; onToast: (label: string, undo: () => void) => void }) {
  const today = todayISO();
  const doneCards = cards.filter((c) => c.status === "done" && !c.archived_at && c.completed_at && toISO(new Date(c.completed_at)) === today);
  const doneTodos = todos.filter((t) => t.done && t.completed_at && toISO(new Date(t.completed_at)) === today);
  if (!doneCards.length && !doneTodos.length) return null;
  return (
    <div className="opacity-70">
      <DeskLogbook cards={doneCards} todos={doneTodos} folders={folders} onToast={onToast} heading="Completed" />
    </div>
  );
}

/** Print → Title only / Title and content: the list as shown, on white paper. */
function printList(title: string, entries: Entry[], v: ListView, f: Facts, withContent: boolean, list: string) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
  const groups = groupEntries(entries, v, f, list);
  const body = groups
    .map((g) => {
      const rows = g.entries
        .map((e) => {
          const d = f.date(e);
          const extra = withContent
            ? `${f.notes(e) ? `<div class="notes">${esc(f.notes(e)).replace(/\n/g, "<br>")}</div>` : ""}${f
                .stepsOf(e)
                .map((s) => `<div class="step">${s.done ? "☑" : "☐"} ${esc(s.title)}</div>`)
                .join("")}`
            : "";
          return `<li><span class="box">☐</span> ${esc(f.title(e))}${d ? ` <span class="date">${esc(shortDate(d))}</span>` : ""}${extra}</li>`;
        })
        .join("");
      return `${g.label ? `<h2>${esc(g.label)}</h2>` : ""}<ul>${rows}</ul>`;
    })
    .join("");
  const w = window.open("", "_blank", "width=820,height=900");
  if (!w) return false;
  w.document.write(`<!doctype html><html><head><title>${esc(title)}</title><style>
body{font:14px/1.45 -apple-system,"Segoe UI",system-ui,sans-serif;color:#111;background:#fff;margin:32px}
h1{font-size:24px;margin:0 0 4px}.sub{color:#666;font-size:12px;margin-bottom:16px}
h2{font-size:15px;margin:20px 0 6px;padding-bottom:4px;border-bottom:1px solid #ddd}
ul{list-style:none;padding:0;margin:0}li{padding:4px 0;break-inside:avoid}
.box{color:#888}.date{color:#888;font-size:12px}.notes{color:#444;margin:2px 0 0 22px;white-space:normal}.step{margin:1px 0 0 22px;color:#333}
</style></head><body><h1>${esc(title)}</h1><div class="sub">Printed ${esc(new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }))}</div>${body || "<p>Nothing here.</p>"}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 150);
  return true;
}

/** Print the Inbox: each capture, and its note and link with content. */
function printInbox(rows: { title: string; note?: string | null; url?: string | null }[], withContent: boolean) {
  const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
  const w = window.open("", "_blank", "width=820,height=900");
  if (!w) return false;
  const body = rows
    .map((r) => `<li>☐ ${esc(r.title)}${withContent ? `${r.note ? `<div class="notes">${esc(r.note)}</div>` : ""}${r.url ? `<div class="notes">${esc(r.url)}</div>` : ""}` : ""}</li>`)
    .join("");
  w.document.write(`<!doctype html><html><head><title>Inbox</title><style>body{font:14px/1.45 -apple-system,"Segoe UI",system-ui,sans-serif;color:#111;background:#fff;margin:32px}h1{font-size:24px}ul{list-style:none;padding:0}li{padding:4px 0}.notes{color:#555;margin-left:22px}</style></head><body><h1>Inbox</h1><ul>${body || "<li>Nothing here.</li>"}</ul></body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 150);
  return true;
}

/** Share: the list as plain text, through the phone's share sheet, or copied. */
function shareText(title: string, lines: string[], onToast: (label: string, undo: () => void) => void) {
  const text = [title, ...lines].join("\n");
  if (navigator.share) {
    navigator.share({ title, text }).catch(() => {});
    return;
  }
  navigator.clipboard?.writeText(text).then(
    () => onToast(`${title} copied`, () => {}),
    () => {},
  );
}

/** List activities: the latest History of the projects in a list, newest first. */
function ListActivities({ title, cards, onClose }: { title: string; cards: Card[]; onClose: () => void }) {
  const [loaded, setLoaded] = useState<{ key: string; rows: CardActivity[] } | null>(null);
  const ids = cards.slice(0, 150).map((c) => c.id);
  const key = ids.join(",");
  const rows = !key ? [] : loaded?.key === key ? loaded.rows : null;
  useEffect(() => {
    let off = false;
    const list = key ? key.split(",") : [];
    if (!list.length) return;
    createClient()
      .from("card_activity")
      .select("*")
      .in("card_id", list)
      .order("updated_at", { ascending: false })
      .limit(60)
      .then(({ data }) => !off && setLoaded({ key, rows: (data ?? []) as CardActivity[] }));
    return () => {
      off = true;
    };
  }, [key]);
  const name = (id: string) => cards.find((c) => c.id === id)?.title ?? "";
  return (
    <Sheet open onClose={onClose} title={`${title} activity`}>
      {rows === null ? (
        <p className="px-1 py-4 text-[14px] text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="px-1 py-4 text-[14px] text-muted">Nothing has happened here yet.</p>
      ) : (
        <ul className="divide-y divide-line-soft">
          {rows.map((a) => (
            <li key={a.id} className="flex items-start gap-2.5 py-2">
              <span
                aria-hidden
                className="mt-0.5 flex size-[22px] shrink-0 items-center justify-center rounded-pill text-[11px] font-semibold text-paper"
                style={{ background: a.actor_person === P2 ? "var(--pink)" : a.actor_person === P1 ? "var(--blue)" : "var(--muted)" }}
              >
                {a.actor_person === P2 ? INITIAL2 : a.actor_person === P1 ? INITIAL1 : "·"}
              </span>
              <span className="min-w-0 flex-1 text-[14px]">
                <span className="block truncate font-semibold capitalize">{name(a.card_id)}</span>
                <span className="text-ink/80">{historyLine(a)}</span>
              </span>
              <span className="shrink-0 text-[12px] font-semibold text-muted">{historyTimestamp(a.updated_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

/** The title row of a list with Group and sort and ••• More on the right. */
function ViewTitle({ list, title, entries, onToast }: { list: string; title: string; entries: Entry[]; onToast: (label: string, undo: () => void) => void }) {
  const f = useEntryFacts();
  const { view: v } = useListView(list);
  const [activities, setActivities] = useState(false);
  const projects = entries.flatMap((e) => (e.kind === "project" ? [e.card] : e.kind === "step" ? [f.cardOf(e)].filter((c): c is Card => !!c) : []));
  return (
    <>
      <PageTitle
        title={title}
        icon={list}
        right={
          <ListViewMenus
            list={list}
            onPrint={(withContent) => {
              if (!printList(title, entries, v, f, withContent, list)) onToast("Allow pop-ups to print", () => {});
            }}
            onShare={() => shareText(title, groupEntries(entries, v, f, list).flatMap((g) => g.entries.map((e) => `• ${f.title(e)}`)), onToast)}
            onActivities={() => setActivities(true)}
          />
        }
      />
      {activities && <ListActivities title={title} cards={[...new Map(projects.map((c) => [c.id, c])).values()]} onClose={() => setActivities(false)} />}
    </>
  );
}
