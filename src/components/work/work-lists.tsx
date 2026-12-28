"use client";

// Work mode in the Lists layout (the owner only): the same lists as Personal, for Work cards.
// Inbox (private Work captures), Today (late, due today or When today, plus Area to-dos for
// today), Upcoming (a due date or When day ahead), Anytime (Up Next, Doing, Waiting), Someday
// (Backlog) and Logbook (Done), plus a Work Area's page with its cards and to-dos. On a phone, Work Home is plain
// rows like Personal's: the lists, then the cards with no Area and each Work Area with its cards
// in one list (drag them anywhere, see `AreaTree`). Tapping a card opens the Work card window.
// The view is in the address: /work?l=today (and l=area&a=<id>, l=matrix); /work alone is Home
// on a phone and a tablet, and Today on a computer (Work's Dashboard was removed 2026-11-16).
import { ModeRow } from "@/components/mode-switch";
import { WorkMatrix } from "./work-matrix";
import { useShowCalendar } from "@/lib/store";
import { WorkAnytime, WorkGrouped, WorkInbox, WorkLogbook, WorkPageTitle, WorkSomeday, WorkToday, WorkUpcoming, WorkViewMenus, useWorkRows, WorkCube, WORK_INBOX_PANE } from "./work-desk";
import { useListView } from "@/lib/list-view";
import { EmojiSheet, WorkAreaMark } from "@/components/area-icon";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useRef, useState } from "react";
import { daysFromToday, shortDate, todayISO } from "@/lib/dates";
import { toggleFoldedArea, useFoldedAreas } from "@/lib/projects-view";
import {
  byWorkPriorityThenPosition,
  stepsOf,
  useWorkBoard,
  type WorkCard,
  type WorkTodo,
} from "@/lib/work-board";
import { AreaTree, spotPatch } from "@/components/area-tree";
import { BackPill, DueLabel, ListIcon, Pie, dueBits } from "@/components/ios";
import { ChevronDown, PlusIcon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { useIsDesktop } from "@/components/card/window";
import { StarGlyph, WhenCard, undoReminder } from "@/components/project/when";
import { ToolbarBar } from "@/components/desk-toolbar";
import { useDoubleTap } from "@/lib/double-tap";
import { treeSections } from "@/components/sidebar-tree";
import { MENU_ICON, sidebarRow } from "@/components/sidebar-lists";

export const WORK_LISTS = ["today", "upcoming", "anytime", "someday", "logbook"] as const;
export type WorkListKey = (typeof WORK_LISTS)[number] | "home" | "area" | "inbox" | "matrix";
const LABEL: Record<(typeof WORK_LISTS)[number], string> = {
  today: "Today",
  upcoming: "Upcoming",
  anytime: "Anytime",
  someday: "Someday",
  logbook: "Logbook",
};

const open = (c: WorkCard) => !c.archived_at && c.status !== "done";

/** The day a Work card shows under: a late due date wins, then its When day, then whichever
 *  of When and due comes first (the same rule as Personal's `cardDay`). */
export function workDay(c: WorkCard): string | null {
  const due = c.due_date;
  const when = c.when_on ?? null;
  if (due && daysFromToday(due) < 0) return due;
  if (when && due) return when < due ? when : due;
  return when ?? due;
}

/** Which cards (and Area to-dos) each Work list shows; the menu and the pages use the same rule. */
export function workBuckets(cards: WorkCard[], todos: WorkTodo[] = []) {
  const live = cards.filter(open);
  const dated = live.filter((c) => workDay(c)).sort((a, b) => workDay(a)!.localeCompare(workDay(b)!));
  const today = todayISO();
  const scheduled = (c: WorkCard) => !!c.due_date || (!!c.when_on && c.when_on > today);
  return {
    today: dated.filter((c) => workDay(c)! <= today),
    upcoming: dated,
    // Anything with a due date or a When day still to come is in Today or Upcoming, not in
    // Anytime or Someday (Things' rules, the same as Personal's).
    anytime: live.filter((c) => c.status !== "backlog" && !scheduled(c)),
    someday: live.filter((c) => c.status === "backlog" && !scheduled(c)),
    logbook: cards
      .filter((c) => !c.archived_at && c.status === "done")
      .sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? "")),
    todosToday: todos.filter((t) => !t.done && t.when_on && t.when_on <= today),
    todosDone: todos.filter((t) => t.done).sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? "")),
  };
}

export function WorkLists({
  view,
  areaId,
  search = "",
  phone,
  onOpen,
  onNew,
  onToast,
  startCapture = false,
  onCaptureStarted,
}: {
  view: WorkListKey;
  areaId: string | null;
  /** The computer menu's search (`?q=`): Work cards whose title or notes match. */
  search?: string;
  /** Below 768px: Home is the list of lists and Areas (the tablet gets a lists card and the Areas). */
  phone: boolean;
  onOpen: (id: string) => void;
  onNew: () => void;
  onToast: (label: string, undo: () => void) => void;
  /** The computer menu's New to Inbox (`?add=capture` on the Inbox): type a new capture right away. */
  startCapture?: boolean;
  onCaptureStarted?: () => void;
}) {
  const { cards, areas, todos, inbox, extrasReady, actions } = useWorkBoard();
  const showCalendar = useShowCalendar();
  const b = workBuckets(cards, todos);
  // From a tablet up Home is a lists card and the Areas, like Personal's tablet Home (a
  // computer opens Today instead; see the Work page).
  const shown: WorkListKey | "tablet" = view === "home" && !phone ? "tablet" : view;
  const area = areas.find((a) => a.id === areaId);
  // Group and sort / ••• More, saved per list (and per Area) on this device, like Personal's.
  const lvKey = shown === "area" ? `work.area.${areaId ?? "none"}` : `work.${shown}`;
  const lv = useListView(lvKey);
  // The When card for a Work card or an Area to-do, the to-do sheet, the picked Inbox item,
  // and a new line typed right in the list (an Inbox capture or an Area to-do).
  const [whenFor, setWhenFor] = useState<WorkCard | null>(null);
  const [whenTodo, setWhenTodo] = useState<WorkTodo | null>(null);
  const [openTodo, setOpenTodo] = useState<WorkTodo | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [pickingIcon, setPickingIcon] = useState(false);
  const router = useRouter();
  // Like Things: one tap picks a row out (the toolbar's When and Move act on it), a double tap opens it.
  const { tap, lit } = useDoubleTap();
  const [sel, setSel] = useState<{ kind: "card" | "todo"; id: string } | null>(null);
  const [moving, setMoving] = useState<{ kind: "card" | "todo"; id: string } | null>(null);
  // One click opens a card in the right pane on a computer, like Personal's lists.
  const desktop = useIsDesktop();
  const pickRow = (e: React.MouseEvent, kind: "card" | "todo", id: string, open: () => void) => {
    tap(e, id, open, undefined, desktop && kind === "card" && view !== "home" && view !== "matrix");
    setSel({ kind, id });
  };
  // Things' plain rows, the same as Personal's lists (work-desk.tsx).
  const r = useWorkRows({
    lit,
    onTap: pickRow,
    onOpenCard: onOpen,
    onOpenTodo: (t) => setOpenTodo(t),
    onWhenCard: extrasReady ? (c) => setWhenFor(c) : undefined,
    onWhenTodo: extrasReady ? (t) => setWhenTodo(t) : undefined,
    onToast,
  });
  const [typingOn, setTypingOn] = useState(false);
  // The menu's New to Inbox opens the line too; closing it also clears that from the address.
  const typing = typingOn || (startCapture && extrasReady && view === "inbox");
  const setTyping = (on: boolean) => {
    setTypingOn(on);
    if (!on && startCapture) onCaptureStarted?.();
  };

  const pickedCard = sel?.kind === "card" ? cards.find((c) => c.id === sel.id) : undefined;
  const pickedTodo = sel?.kind === "todo" ? todos.find((t) => t.id === sel.id) : undefined;
  // The + adds right where you are: a capture in the Inbox, a to-do in an Area, else a new card.
  const plus = () => {
    if (extrasReady && (shown === "inbox" || (shown === "area" && area))) setTyping(true);
    else onNew();
  };
  const sortedAreas = [...areas].sort((x, y) => x.position - y.position);
  const q = search.trim().toLowerCase();

  return (
    <div className="">
      {view !== "home" && (
        // On a computer the back pill hides (the menu gets you around), like Personal's.
        <div className="mb-2 flex h-11 items-center gap-2 lg:h-8">
          <BackPill href="/work" label="Work" />
        </div>
      )}

      {q && (
        <>
          <WorkPageTitle title="Search" />
          <div className="mt-4">
            {cards
              .filter((c) => !c.archived_at && `${c.title}\n${c.notes}`.toLowerCase().includes(q))
              .sort(byWorkPriorityThenPosition)
              .map((c) => r.cardRow(c))}
          </div>
        </>
      )}

      {!q && shown === "home" && (
        <WorkHome
          counts={{ today: b.today.length + b.todosToday.length, inbox: extrasReady ? inbox.length : null }}
          lateToday={b.today.some((c) => c.due_date && daysFromToday(c.due_date) < 0)}
          onOpen={onOpen}
        />
      )}

      {!q && shown === "inbox" && (
        <WorkInbox
          typing={typing}
          onTyped={(text) => {
            if (text) actions.addInbox({ title: text });
            setTyping(false);
          }}
          onOpenCard={onOpen}
          onOpenPane={desktop ? (id) => onOpen(`${WORK_INBOX_PANE}${id}`) : undefined}
          onToast={onToast}
          newLine={(done) => <NewLine placeholder="New to Inbox" box onDone={done} />}
        />
      )}

      {!q && shown === "tablet" && (
        // A tablet's Home, like Personal's: the lists in a card, then each Area with its cards.
        <>
          <WorkPageTitle title="Home" />
          <section className="bg-surface/30 border border-line-soft rounded-lg mt-3 grid grid-cols-2 overflow-hidden lg:hidden [&>*]:border-line-soft [&>*:nth-child(even)]:border-l [&>*:nth-child(n+3)]:border-t">
            {(["inbox", "today", ...WORK_LISTS.slice(1), "matrix"] as const).map((k) => {
              const n = k === "inbox" ? (extrasReady ? inbox.length : 0) : k === "today" ? b.today.length + b.todosToday.length : k === "anytime" || k === "someday" ? b[k].length : 0;
              return (
                <Link key={k} href={`/work?l=${k}`} className="flex min-h-[46px] items-center gap-3 px-3.5">
                  <ListIcon list={k} size={26} />
                  <span className="flex-1 text-[16px] font-semibold">{k === "inbox" ? "Inbox" : k === "matrix" ? "Matrix" : LABEL[k]}</span>
                  {n > 0 && <span className={`text-[15px] font-semibold tabular-nums ${k === "inbox" ? "text-err" : "text-muted"}`}>{n}</span>}
                </Link>
              );
            })}
            {showCalendar && (
              <Link href="/calendar" className="flex min-h-[46px] items-center gap-3 px-3.5">
                <ListIcon list="calendar" size={26} />
                <span className="flex-1 text-[16px] font-semibold">Calendar</span>
              </Link>
            )}
          </section>
          <div className="mt-4">
            <h2 className="on-bg px-1 pt-7 text-[20px] font-semibold">Areas</h2>
            {sortedAreas.map((a) => {
              const list = cards.filter((c) => open(c) && c.area_id === a.id).sort((x, y) => x.position - y.position);
              return (
                <div key={a.id}>
                  {r.areaHeader(a)}
                  {list.map((c) => r.cardRow(c))}
                </div>
              );
            })}
          </div>
        </>
      )}

      {!q && shown === "matrix" && (
        // The Eisenhower Matrix, the same as Personal's.
        <>
          <WorkPageTitle title="Matrix" icon="matrix" />
          <WorkMatrix cards={cards.filter(open)} onOpen={onOpen} onToast={onToast} />
        </>
      )}

      {!q && shown === "today" && (
        <>
          <WorkPageTitle title="Today" icon="today" right={<WorkViewMenus list="work.today" title="Today" cards={b.today} todos={b.todosToday} onToast={onToast} />} />
          {lv.view.custom ? <WorkGrouped r={r} list={lvKey} view={lv.view} cards={b.today} todos={b.todosToday} /> : <WorkToday r={r} cards={b.today} todos={b.todosToday} />}
        </>
      )}
      {!q && shown === "upcoming" && (
        <>
          <WorkPageTitle title="Upcoming" icon="upcoming" right={<WorkViewMenus list="work.upcoming" title="Upcoming" cards={b.upcoming} todos={todos.filter((t) => !t.done && !!t.when_on && t.when_on > todayISO())} onToast={onToast} />} />
          {lv.view.custom ? <WorkGrouped r={r} list={lvKey} view={lv.view} cards={b.upcoming} todos={todos.filter((t) => !t.done && !!t.when_on && t.when_on > todayISO())} /> : <WorkUpcoming r={r} cards={b.upcoming} todos={todos} dayOf={workDay} />}
        </>
      )}
      {!q && shown === "anytime" && (
        <>
          <WorkPageTitle title="Anytime" icon="anytime" right={<WorkViewMenus list="work.anytime" title="Anytime" cards={b.anytime} todos={todos.filter((t) => !t.done)} onToast={onToast} />} />
          {lv.view.custom ? <WorkGrouped r={r} list={lvKey} view={lv.view} cards={b.anytime} todos={todos.filter((t) => !t.done)} /> : <WorkAnytime r={r} cards={b.anytime} todos={todos} active={cards.filter(open)} />}
        </>
      )}
      {!q && shown === "someday" && (
        <>
          <WorkPageTitle title="Someday" icon="someday" right={<WorkViewMenus list="work.someday" title="Someday" cards={b.someday} todos={[]} onToast={onToast} />} />
          {lv.view.custom ? <WorkGrouped r={r} list={lvKey} view={lv.view} cards={b.someday} todos={[]} /> : <WorkSomeday r={r} cards={[...b.someday].sort(byWorkPriorityThenPosition)} />}
        </>
      )}
      {!q && shown === "logbook" && (
        <>
          <WorkPageTitle title="Logbook" icon="logbook" right={<WorkViewMenus list="work.logbook" title="Logbook" cards={b.logbook} todos={b.todosDone} onToast={onToast} />} />
          {lv.view.custom ? <WorkGrouped r={r} list={lvKey} view={lv.view} cards={b.logbook} todos={b.todosDone} /> : <WorkLogbook cards={b.logbook} todos={b.todosDone} onOpenCard={onOpen} onOpenTodo={(t) => setOpenTodo(t)} onToast={onToast} />}
        </>
      )}
      {!q && shown === "area" && area && (
        // An Area page like Personal's: the cube in the Area's color, its emoji and name (tap to
        // rename) with a ••• (New Card, Change Icon, Delete Area), then its cards and to-dos.
        <div>
          <div className="flex items-center gap-2.5 px-1 lg:gap-[2px]">
            <button type="button" aria-label={`Change the icon for ${area.name}`} onClick={() => setPickingIcon(true)} className="flex shrink-0 items-center gap-1.5 lg:gap-[5px]">
              <span className="flex w-8 justify-center lg:w-auto">
                <WorkCube area={area} className="size-6 lg:size-[35px]" />
              </span>
              {area.emoji && (
                <>
                  <span className="flex lg:hidden">
                    <WorkAreaMark area={area} size={24} />
                  </span>
                  <span className="hidden lg:flex">
                    <WorkAreaMark area={area} size={30} />
                  </span>
                </>
              )}
            </button>
            {draft === null ? (
              <h1 className="min-w-0">
                <button type="button" onClick={() => setDraft(area.name)} title="Rename" className="on-bg block max-w-full truncate text-left text-[28px] leading-9 font-semibold">
                  {area.name}
                </button>
              </h1>
            ) : (
              <input
                autoFocus
                aria-label="Area name"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => {
                  const name = draft.trim();
                  if (name && name !== area.name) actions.updateArea(area.id, { name });
                  setDraft(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") setDraft(null);
                }}
                enterKeyHint="done"
                className="on-bg w-full min-w-0 flex-1 rounded-sm bg-transparent text-[28px] leading-9 font-semibold outline-none"
              />
            )}
            <span className="flex-1" />
            {draft === null && (
              // Group and sort and ••• More like Personal's Areas; the Area's own actions sit at the bottom of More.
              <WorkViewMenus
                list={lvKey}
                area
                title={area.name}
                cards={cards.filter((c) => open(c) && c.area_id === area.id)}
                todos={todos.filter((t) => t.area_id === area.id && !t.done)}
                onToast={onToast}
                extra={[
                  { label: "Rename", onClick: () => setDraft(area.name) },
                  { label: "Change Icon", onClick: () => setPickingIcon(true) },
                  { label: "New Card", icon: <PlusIcon className="size-[18px]" />, onClick: onNew },
                  ...(extrasReady ? [{ label: "New To-Do", icon: <PlusIcon className="size-[18px]" />, onClick: () => setTyping(true) }] : []),
                  {
                    label: "Delete Area",
                    onClick: () => {
                      if (!confirm(`Delete the ${area.name} Area? Its cards stay, with no Area.`)) return;
                      actions.deleteArea(area.id);
                      router.push("/work");
                    },
                  },
                ]}
              />
            )}
          </div>
          {pickingIcon && (
            <EmojiSheet folder={{ name: area.name, emoji: area.emoji ?? null }} onClose={() => setPickingIcon(false)} onSave={(emoji) => actions.updateArea(area.id, { emoji })} />
          )}
          {lv.view.custom && (
            <WorkGrouped r={r} list={lvKey} view={lv.view} cards={cards.filter((c) => open(c) && c.area_id === area.id).sort((x, y) => x.position - y.position)} todos={todos.filter((t) => t.area_id === area.id && !t.done).sort((x, y) => x.position - y.position)} />
          )}
          <div className={`mt-6 lg:mt-9 ${lv.view.custom ? "hidden" : ""}`}>
            {cards.filter((c) => open(c) && c.area_id === area.id).sort((x, y) => x.position - y.position).map((c) => r.cardRow(c))}
          </div>
          {extrasReady && !lv.view.custom && (
            <div className="mt-5">
              {todos.filter((t) => t.area_id === area.id && !t.done).sort((x, y) => x.position - y.position).map(r.todoRow)}
              {typing && (
                <NewLine
                  placeholder="New To-Do"
                  box
                  onDone={(text) => {
                    if (text) actions.createTodo(area.id, text);
                    setTyping(false);
                  }}
                />
              )}
            </div>
          )}
        </div>
      )}
      {whenFor && (
        <WhenCard
          name={whenFor.title}
          selected={whenFor.when_on ?? null}
          canClear={!!whenFor.when_on}
          someday
          reminder={{ at: whenFor.remind_at ?? null, set: (at) => actions.setReminder("work_cards", whenFor.id, at) }}
          onClose={() => setWhenFor(null)}
          onPick={(when, label) => {
            const c = whenFor;
            const was = { status: c.status, position: c.position, when_on: c.when_on ?? null };
            if (when === "someday") actions.whenSomeday(c.id);
            else actions.setWhen(c.id, when.date);
            onToast(label, () => {
              actions.restoreWhen(c.id, was);
              undoReminder((at) => actions.setReminder("work_cards", c.id, at), c.remind_at ?? null);
            });
            setWhenFor(null);
          }}
        />
      )}
      {whenTodo && (
        <WhenCard
          name={whenTodo.title}
          selected={whenTodo.when_on}
          canClear={!!whenTodo.when_on}
          reminder={{ at: whenTodo.remind_at ?? null, set: (at) => actions.setReminder("work_todos", whenTodo.id, at) }}
          onClose={() => setWhenTodo(null)}
          onPick={(when, label) => {
            const t = whenTodo;
            if (when === "someday") return;
            actions.updateTodo(t.id, { when_on: when.date });
            onToast(label, () => {
              actions.updateTodo(t.id, { when_on: t.when_on });
              undoReminder((at) => actions.setReminder("work_todos", t.id, at), t.remind_at ?? null);
            });
            setWhenTodo(null);
          }}
        />
      )}
      {openTodo && <TodoSheet todo={todos.find((t) => t.id === openTodo.id) ?? openTodo} onClose={() => setOpenTodo(null)} onWhen={(t) => { setOpenTodo(null); setWhenTodo(t); }} onToast={onToast} />}

      <button
        type="button"
        aria-label={extrasReady && shown === "inbox" ? "New to Inbox" : extrasReady && shown === "area" ? "New to-do" : "New card"}
        data-shortcut="new"
        onClick={plus}
        className="bg-accent hover:bg-accent-hover text-accent-ink fixed right-5 bottom-[calc(var(--tabbar)+1.25rem)] z-40 flex size-[58px] items-center justify-center rounded-pill md:right-8 md:bottom-8 lg:hidden"
      >
        <PlusIcon className="size-6" />
      </button>
      {/* On a computer Things' bottom toolbar takes the + (since 2026-10-23): New, New Card
          inside an Area, When and Move for the row picked out by one tap, and Quick Find. */}
      {!phone && (
        <ToolbarBar
          onNew={plus}
          newLabel={extrasReady && shown === "inbox" ? "New to Inbox" : extrasReady && shown === "area" ? "New To-Do" : "New Card"}
          onNewProject={extrasReady && shown === "area" && area ? onNew : undefined}
          newProjectLabel="New Card"
          onWhen={
            pickedCard && pickedCard.status !== "done" && extrasReady
              ? () => setWhenFor(pickedCard)
              : pickedTodo && !pickedTodo.done
                ? () => setWhenTodo(pickedTodo)
                : undefined
          }
          onMove={pickedCard || pickedTodo ? () => setMoving(sel) : undefined}
        />
      )}
      {moving && (
        <Sheet open onClose={() => setMoving(null)} title="Move to">
          <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft mt-1 overflow-hidden">
            {[...(moving.kind === "card" ? [{ id: null as string | null, name: "No Area" }] : []), ...[...areas].sort((x, y) => x.position - y.position)].map((a) => (
              <button
                key={a.id ?? "none"}
                type="button"
                onClick={() => {
                  if (moving.kind === "card") {
                    const c = cards.find((x) => x.id === moving.id);
                    if (c) {
                      actions.updateCard(c.id, { area_id: a.id });
                      onToast(`Moved to ${a.name}`, () => actions.updateCard(c.id, { area_id: c.area_id }));
                    }
                  } else if (a.id) {
                    const t = todos.find((x) => x.id === moving.id);
                    if (t) {
                      actions.updateTodo(t.id, { area_id: a.id });
                      onToast(`Moved to ${a.name}`, () => actions.updateTodo(t.id, { area_id: t.area_id }));
                    }
                  }
                  setMoving(null);
                }}
                className="flex min-h-[50px] w-full items-center px-4 text-left text-[17px]"
              >
                {a.name}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}

/** A new line typed right in the list (Enter or tapping away saves; empty or Esc closes). */
function NewLine({ placeholder, box = false, onDone }: { placeholder: string; box?: boolean; onDone: (text: string) => void }) {
  const [text, setText] = useState("");
  // A ref, not state: Enter and the blur that follows can land in the same tick.
  const done = useRef(false);
  const finish = (value: string) => {
    if (done.current) return;
    done.current = true;
    onDone(value.trim());
  };
  return (
    <div className="flex h-12 items-center gap-3 rounded-lg bg-accent-soft px-3.5">
      <span className={`size-[20px] shrink-0 border-2 border-overlay ${box ? "rounded-xs" : "rounded-pill"}`} />
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => finish(text)}
        onKeyDown={(e) => {
          if (e.key === "Enter") finish(text);
          if (e.key === "Escape") finish("");
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        enterKeyHint="done"
        className="min-w-0 flex-1 bg-transparent text-[17px] font-medium outline-none placeholder:text-muted"
      />
    </div>
  );
}

/** An Area to-do's sheet: title, notes, When and Delete (with Undo). Saves as you go. */
function TodoSheet({
  todo,
  onClose,
  onWhen,
  onToast,
}: {
  todo: WorkTodo;
  onClose: () => void;
  onWhen: (t: WorkTodo) => void;
  onToast: (label: string, undo: () => void) => void;
}) {
  const { actions } = useWorkBoard();
  const [title, setTitle] = useState(todo.title);
  const [notes, setNotes] = useState(todo.notes);
  const save = () => {
    const t = title.trim();
    if ((t && t !== todo.title) || notes !== todo.notes) actions.updateTodo(todo.id, { title: t || todo.title, notes });
  };
  return (
    <Sheet
      open
      onClose={() => {
        save();
        onClose();
      }}
      title="To-do"
    >
      <div className="flex flex-col gap-3">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="To-do title"
          className="h-11 rounded-lg bg-well px-3 text-[17px] font-semibold outline-none"
        />
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Notes"
          rows={4}
          className="rounded-lg bg-well px-3 py-2 text-[16px] outline-none placeholder:text-muted"
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              save();
              onWhen(todo);
            }}
            className="flex h-10 items-center gap-1.5 rounded-pill bg-well px-4 text-[15px] font-semibold"
          >
            <StarGlyph className="size-4 text-yellow" />
            {todo.when_on ? shortDate(todo.when_on) : "When"}
          </button>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => {
              const was = todo;
              actions.deleteTodo(todo.id);
              onToast(`${todo.title} deleted`, () => actions.restoreTodo(was));
              onClose();
            }}
            className="h-10 rounded-pill bg-well px-4 text-[15px] font-semibold text-err"
          >
            Delete
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/** Work Home on a phone: the lists, then the cards and Work Areas in one list, like Personal. */
function WorkHome({ counts, lateToday, onOpen }: { counts: { today: number; inbox: number | null }; lateToday: boolean; onOpen: (id: string) => void }) {
  const { cards: all, areas, items, actions } = useWorkBoard();
  const folded = useFoldedAreas();
  const homeOrder = all.length > 0 && "home_after" in all[0];
  const cards = all.filter(open);
  const sorted = [...areas].sort((a, b) => a.position - b.position);
  const areaIds = sorted.map((a) => a.id);
  const { itemsIn, looseAfter } = treeSections(cards, areaIds, (c) => c.area_id);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const row = "flex h-11 items-center gap-3.5 px-1";
  const label = "on-bg min-w-0 flex-1 truncate text-[17px]";
  const showCalendar = useShowCalendar();
  const listRow = (key: (typeof WORK_LISTS)[number] | "inbox" | "matrix" | "calendar", count?: number, tone = "") => (
    <Link key={key} href={key === "calendar" ? "/calendar" : `/work?l=${key}`} className={row}>
      <span className="flex w-7 shrink-0 justify-center">
        <ListIcon list={key} size={24} />
      </span>
      <span className={label}>{key === "inbox" ? "Inbox" : key === "matrix" ? "Matrix" : key === "calendar" ? "Calendar" : LABEL[key]}</span>
      {!!count && <span className={`on-bg-muted text-[16px] font-semibold tabular-nums ${tone || "text-muted"}`}>{count}</span>}
    </Link>
  );
  return (
    <div>
      {counts.inbox !== null && <div className="mt-3">{listRow("inbox", counts.inbox)}</div>}
      <div className={counts.inbox !== null ? "mt-2.5" : "mt-3"}>
        {listRow("today", counts.today, lateToday ? "text-err" : "")}
        {listRow("upcoming")}
        {listRow("anytime")}
        {listRow("someday")}
      </div>
      <div className="mt-2.5">
        {listRow("logbook")}
        {listRow("matrix")}
        {showCalendar && listRow("calendar")}
      </div>
      <hr className="mx-1 mt-5 border-0 border-t border-line-soft" />
      <div className="mt-4">
        <AreaTree
          column="work-home"
          areaIds={areaIds}
          itemsIn={(a) => itemsIn(a).map((c) => c.id)}
          looseAfter={(a) => looseAfter(a).map((c) => c.id)}
          folded={folded}
          onMoveArea={(id, before) => actions.moveArea(id, before)}
          onPlace={(id, before, group, spot) => {
            const card = byId.get(id);
            if (!card) return;
            const p = spotPatch(spot, { area: card.area_id, after: card.home_after ?? null }, homeOrder);
            actions.placeCard(
              id,
              before,
              group.map((g) => byId.get(g)!).filter(Boolean),
              { ...("area" in p ? { area_id: p.area } : {}), ...("after" in p ? { home_after: p.after } : {}) },
            );
          }}
          renderArea={(id, _i, over) => {
            const a = sorted.find((x) => x.id === id)!;
            const shut = folded.includes(id);
            const count = itemsIn(id).length;
            return (
              <div className={`flex h-11 items-center gap-1 rounded-lg pl-1 ${over ? "bg-accent-soft ring-2 ring-accent" : ""}`}>
                <Link href={`/work?l=area&a=${id}`} className="flex min-w-0 flex-1 items-center gap-3.5 self-stretch" draggable={false}>
                  <span className="flex w-7 shrink-0 justify-center">
                    <WorkAreaMark area={a} size={18} dot="size-[15px] rounded-xs" />
                  </span>
                  <span className="on-bg min-w-0 truncate text-[17px] font-semibold">{a.name}</span>
                  {shut && count > 0 && <span className="on-bg-muted shrink-0 text-[14px] text-muted">{count}</span>}
                </Link>
                <button
                  type="button"
                  aria-label={`${shut ? "Show" : "Hide"} ${a.name} cards`}
                  aria-expanded={!shut}
                  onClick={() => toggleFoldedArea(id)}
                  className="on-bg-muted flex size-11 shrink-0 items-center justify-center text-muted"
                >
                  <ChevronDown className={`size-[14px] transition-transform ${shut ? "-rotate-90" : ""}`} />
                </button>
              </div>
            );
          }}
          renderItem={(id) => {
            const c = byId.get(id)!;
            const steps = stepsOf(items, id);
            const due = dueBits({ due_date: c.due_date, status: "todo" });
            return (
              <button type="button" onClick={() => onOpen(id)} className={`${row} w-full text-left`}>
                <span className="flex w-7 shrink-0 justify-center">
                  <Pie fraction={steps.length ? steps.filter((s) => s.done).length / steps.length : 0} late={due?.tone === "late"} size={21} />
                </span>
                <span className={`${label} capitalize`}>{c.title}</span>
                {due?.tone === "late" && <DueLabel {...due} />}
              </button>
            );
          }}
          divider={<div className="mx-5 my-2.5 border-t border-line-soft" aria-hidden />}
          slotClass="rounded-xl"
        />
      </div>
      <ModeRow />
    </div>
  );
}

/** Work mode's lists in the computer menu: the same rows as Personal's, with Work's counts. */
export function WorkSidebarLists({ current, folded }: { current: string | null; folded: string }) {
  const { cards, todos, inbox } = useWorkBoard();
  const b = workBuckets(cards, todos);
  return (
    <div className="mt-2 flex flex-col">
      {/* Always drawn (even while Work loads), so the rows under it never jump. */}
      <Link href="/work?l=inbox" title="Inbox" className={`inbox-row mb-4 ${sidebarRow(current === "inbox")}`}>
          <ListIcon list="inbox" size={MENU_ICON} />
          <span className={`flex-1 ${folded}`}>Inbox</span>
          {inbox.length > 0 && (
            <span className={`flex h-5 min-w-5 items-center justify-center rounded-pill bg-err px-1.5 text-[11px] font-semibold text-accent-ink ${folded}`}>
              {inbox.length}
            </span>
          )}
        </Link>
      {WORK_LISTS.map((key) => {
        const count = key === "today" ? b.today.length + b.todosToday.length : key === "anytime" || key === "someday" ? b[key].length : 0;
        return (
          <Link key={key} href={`/work?l=${key}`} title={LABEL[key]} className={`${key === "logbook" ? "mt-4" : ""} ${sidebarRow(current === key)}`}>
            <ListIcon list={key} size={MENU_ICON} />
            <span className={`flex-1 ${folded}`}>{LABEL[key]}</span>
            {count > 0 && (
              <span className={`text-[12px] tabular-nums ${folded} text-muted`}>{count}</span>
            )}
          </Link>
        );
      })}
    </div>
  );
}
