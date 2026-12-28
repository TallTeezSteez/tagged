"use client";

import { P1, P2 } from "@/lib/people";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, Suspense, useEffect, useRef, useState } from "react";
import { AreaIcon } from "@/components/area-icon";
import { BoardBackdrop } from "@/components/board-background";
import { BoardHeader, BoardSummary } from "@/components/board-header";
import { AddCardButton, ArchiveAllButton, BoardColumn } from "@/components/board-column";
import { CardTile } from "@/components/card-tile";
import { DueSoonPanel } from "@/components/due-soon-panel";
import {
  ArchiveIcon,
  CheckIcon,
  ChevronRight,
  ClockIcon,
  FolderIcon,
  GearIcon,
  InboxIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
} from "@/components/icons";
import { LensTrack } from "@/components/lens-track";
import { projectsQuery, rememberProjectsView } from "@/components/back-link";
import { PersonFilter, PersonMenu } from "@/components/person-filter";
import { Sheet } from "@/components/sheet";
import { useUndoToast } from "@/components/undo-toast";
import { photosFor, stepsFor, useStore } from "@/lib/store";
import {
  byPriorityThenPosition,
  personName,
  priorityRank,
  STATUSES,
  statusLabel,
  type Card,
  type Person,
  type Status,
} from "@/lib/types";
import { daysFromToday } from "@/lib/dates";
import { Switch } from "@/components/switch";
import { LockGlyph } from "@/components/project/private-mark";
import { BOARD_GRID } from "@/lib/card-size";
import { useCardDrag, type DragTarget } from "@/lib/use-card-drag";

// Each column's icon (design: Projects Calendar Restyle).
const COLUMN_ICON: Record<Status, (p: { className?: string }) => React.ReactNode> = {
  someday: InboxIcon,
  todo: ClockIcon,
  doing: PlayIcon,
  on_hold: PauseIcon,
  done: CheckIcon,
};

export default function ProjectsBoard() {
  return (
    <Suspense>
      <Projects />
    </Suspense>
  );
}

function Projects() {
  const router = useRouter();
  const live = useSearchParams();
  // While a card is open on top (/projects/<id>), keep showing the view it was opened
  // from; the card's address doesn't carry the column, Area, or person.
  const onBoard = usePathname() === "/projects";
  const params = onBoard ? live : new URLSearchParams(projectsQuery());
  const { folders, cards, items, photos, loading, privateReady, mine, actions } = useStore();
  const [adding, setAdding] = useState(false);
  const [toast, showToast] = useUndoToast(
    "bottom-[calc(var(--tabbar)+5.5rem)] md:bottom-6",
  );

  const status = (params.get("s") as Status) || "todo";
  const folderId = params.get("f");
  const folder = folders.find((f) => f.id === folderId);
  // Whose cards to show. Cards for Both count as either person's.
  const person = ([P1, P2] as const).find((p) => p === params.get("p")) ?? null;
  if (onBoard) rememberProjectsView(params.toString());

  function setView(next: { s?: Status; f?: string | null; p?: Person | null }) {
    const q = new URLSearchParams(params.toString());
    if (next.s) q.set("s", next.s);
    for (const key of ["f", "p"] as const) {
      const value = next[key];
      if (value === undefined) continue;
      if (value) q.set(key, value);
      else q.delete(key);
    }
    router.replace(`/projects?${q.toString()}`, { scroll: false });
  }

  const visible = cards.filter(
    (c) =>
      !c.archived_at &&
      (!folderId || c.folder_id === folderId) &&
      (!person || c.assignee === person || c.assignee === "both"),
  );
  const inStatus = (s: Status) =>
    visible.filter((c) => c.status === s).sort(byPriorityThenPosition);
  const archivedCount = cards.filter((c) => c.archived_at).length;
  const scope = [folder?.name, person && personName(person)].filter(Boolean).join(", ");

  // Moves a card to another column, with an Undo that puts it back where it was.
  function moveTo(id: string, to: Status) {
    const card = cards.find((c) => c.id === id)!;
    const column = inStatus(card.status);
    const after = column[column.findIndex((c) => c.id === id) + 1]?.id ?? null;
    actions.moveCard(id, to);
    showToast(`Moved to ${statusLabel(to)}`, () => actions.moveCard(id, card.status, after));
  }

  // Checking a card moves it to Done; unchecking a Done card moves it back to Up Next.
  function toggleDone(id: string) {
    const card = cards.find((c) => c.id === id)!;
    moveTo(id, card.status === "done" ? "todo" : "done");
  }

  // Archive all in Done: archives the Done cards the board is showing (follows the Area
  // and person filter), with an Undo that puts them all back.
  function archiveAll(ids: string[]) {
    actions.archiveCards(ids);
    showToast(`Archived ${ids.length} card${ids.length === 1 ? "" : "s"}`, () => actions.unarchiveCards(ids));
  }

  // Dragging: a card stays inside its priority group, but can go anywhere within it.
  const others = (s: Status, id: string) => inStatus(s).filter((c) => c.id !== id);
  const { ref: boardRef, target: drag } = useCardDrag({
    place(id, s, index) {
      const rank = priorityRank(cards.find((c) => c.id === id)!);
      const list = others(s, id);
      const first = list.filter((c) => priorityRank(c) < rank).length;
      const last = list.filter((c) => priorityRank(c) <= rank).length;
      return Math.min(Math.max(index, first), last);
    },
    onDrop(to: DragTarget) {
      const before = others(to.status, to.id)[to.index]?.id ?? null;
      actions.moveCard(to.id, to.status, before);
    },
  });

  // A column's cards, with a slot where a dragged card will land.
  function column(s: Status) {
    const list = inStatus(s);
    const slot = drag?.status === s && (
      <div
        key="drop-slot"
        style={{ height: drag.height }}
        className="rounded-lg drop-slot"
      />
    );
    const rest = drag ? list.filter((c) => c.id !== drag.id) : list;
    const out: React.ReactNode[] = [];
    if (s === "done" && list.length > 0 && !drag) {
      out.push(<ArchiveAllButton key="archive-all" count={list.length} onClick={() => archiveAll(list.map((c) => c.id))} />);
    }
    for (const card of list) {
      if (slot && card.id === rest[drag.index]?.id) out.push(slot);
      out.push(
        <CardTile
          key={card.id}
          card={card}
          folder={folderId ? undefined : folders.find((f) => f.id === card.folder_id)}
          steps={stepsFor(items, card.id)}
          photos={photosFor(photos, { card_id: card.id })}
          hidden={card.id === drag?.id}
          onToggleDone={() => toggleDone(card.id)}
          onMoveUpNext={() => moveTo(card.id, "todo")}
        />,
      );
    }
    if (slot && drag.index >= rest.length) out.push(slot);
    return out;
  }

  return (
    <div className="flex">
      {/* Fills the space between the side panels, up to five roomy columns wide.
          Tablet and computer: exactly one screen tall, so the board's sideways
          scrollbar sits at the bottom of the screen and each column scrolls itself. */}
      <BoardBackdrop
        board="projects"
        className="min-h-[calc(100dvh-env(safe-area-inset-top))] min-w-0 flex-1"
      >
        <main className="relative mx-auto w-full max-w-[146rem] min-w-0 px-4 pt-5 md:flex md:h-[calc(100dvh-env(safe-area-inset-top))] md:flex-col md:px-6 md:pt-8">
          {/* Same header as Work: big title right on the background. */}
          <BoardHeader
            eyebrow={folder ? "Projects" : undefined}
            title={
              folder ? (
                // In an Area, its emoji and name are the heading, so it's clear where you are.
                <>
                  <AreaIcon folder={folder} size={34} className="on-bg-muted text-muted" />
                  <span className="truncate">{folder.name}</span>
                </>
              ) : (
                "Projects"
              )
            }
            summary={<Summary loading={loading} cards={visible} />}
            actions={
              <>
                <div className="flex shrink-0 gap-2 md:hidden">
                  <PersonMenu value={person} onChange={(p) => setView({ p })} />
                  <Link
                    href="/settings"
                    aria-label="Settings"
                    className="bg-surface/50 border border-line-soft flex size-11 items-center justify-center rounded-md text-accent"
                  >
                    <GearIcon className="size-6" />
                  </Link>
                </div>
                <div className="hidden shrink-0 items-center gap-2.5 md:flex">
                  <PersonFilter value={person} onChange={(p) => setView({ p })} />
                  <button
                    type="button"
                    onClick={() => setAdding(true)}
                    data-shortcut="new"
                    className="bg-accent hover:bg-accent-hover text-accent-ink flex h-11 items-center gap-2 rounded-md pr-5 pl-4 font-semibold"
                  >
                    <PlusIcon /> New Card
                  </button>
                </div>
              </>
            }
          />

          {/* Area chips (the computer layout has these in the sidebar) */}
          <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 lg:hidden">
            {[{ id: null, name: "All", emoji: null }, ...folders].map((f) => {
              const active = (f.id ?? null) === (folderId ?? null);
              return (
                <button
                  key={f.id ?? "all"}
                  type="button"
                  onClick={() => setView({ f: f.id })}
                  className={`flex min-h-11 shrink-0 items-center gap-2 rounded-pill px-4 font-semibold whitespace-nowrap ${
                    active ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/50 border border-line-soft"
                  }`}
                >
                  {f.emoji ? (
                    <AreaIcon folder={f} size={18} />
                  ) : (
                    <FolderIcon className="size-4.5 md:hidden" />
                  )}
                  {f.name}
                </button>
              );
            })}
          </div>

          {loading ? (
            <p className="on-bg-muted mt-8 text-center text-muted">Loading…</p>
          ) : (
            <div ref={boardRef} className="md:flex md:min-h-0 md:flex-1 md:flex-col">
              {/* Phone: one column per screen; swipe left and right between them. */}
              <PhoneBoard
                status={status}
                onChange={(s) => setView({ s })}
                count={(s) => inStatus(s).length}
                column={column}
                empty={(s) =>
                  `Nothing in ${statusLabel(s)}${scope ? ` for ${scope}` : ""}. ${
                    s === "todo" ? "Cards land here once they have a due date." : "Tap + to add a card."
                  }`
                }
                archivedCount={archivedCount}
                onAdd={() => setAdding(true)}
              />

              {/* Tablet and computer: all columns side by side at full size. When they
                  don't fit, the board scrolls sideways (Shift + wheel, trackpad, or scrollbar). */}
              <div
                data-board-scroll
                className="board-scroll mt-5 hidden min-h-0 flex-1 overflow-x-auto pb-3 md:block"
              >
                <div className={`${BOARD_GRID} items-start`}>
                  {STATUSES.map(({ value, label }) => (
                    <Column
                      key={value}
                      status={value}
                      label={label}
                      count={inStatus(value).length}
                      dropping={drag?.status === value}
                      onAdd={
                        // New cards have no due date, so they start in Backlog, not Up Next.
                        value === "todo" ? undefined : (title) => actions.createCard(title, value, folderId, person)
                      }
                    >
                      {column(value)}
                    </Column>
                  ))}
                </div>
              </div>
            </div>
          )}

          {adding && (
            <NewCardSheet
              where={`${statusLabel(status === "todo" ? "someday" : status)}${folder ? ` · ${folder.name}` : ""}`}
              onClose={() => setAdding(false)}
              allowPrivate={privateReady}
              onCreate={(title, isPrivate) => {
                const id = actions.createCard(title, status, folderId, person, false, isPrivate ? mine.user_id || null : null);
                router.push(`/projects/${id}`);
              }}
            />
          )}
        </main>
      </BoardBackdrop>
      {toast}
      <DueSoonPanel />
    </div>
  );
}

/** "1 late · 2 this week · 10 projects", red and amber. Follows the Area and person filter. */
function Summary({ loading, cards }: { loading: boolean; cards: Card[] }) {
  if (loading) return <BoardSummary>&nbsp;</BoardSummary>;
  const open = cards.filter((c) => c.status !== "done" && c.due_date);
  const late = open.filter((c) => daysFromToday(c.due_date!) < 0).length;
  const soon = open.filter((c) => {
    const days = daysFromToday(c.due_date!);
    return days >= 0 && days < 7;
  }).length;
  const parts: React.ReactNode[] = [];
  if (late) parts.push(<span key="l" className="text-err">{late} late</span>);
  if (soon) parts.push(<span key="s" className="text-warn">{soon} this week</span>);
  parts.push(
    <span key="t">
      {cards.length} {cards.length === 1 ? "project" : "projects"}
    </span>,
  );
  return (
    <BoardSummary>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && <span aria-hidden>·</span>}
          {p}
        </Fragment>
      ))}
    </BoardSummary>
  );
}

/**
 * The phone board: every column side by side, one screen wide each, snapping into
 * place as you swipe. The column tabs and add button sit above the tab bar, and
 * follow the swipe. The shown column is kept in the address (?s=).
 */
function PhoneBoard({
  status,
  onChange,
  count,
  column,
  empty,
  archivedCount,
  onAdd,
}: {
  status: Status;
  onChange: (status: Status) => void;
  count: (status: Status) => number;
  column: (status: Status) => React.ReactNode;
  empty: (status: Status) => string;
  archivedCount: number;
  onAdd: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const index = Math.max(0, STATUSES.findIndex((s) => s.value === status));
  // Follows the swipe as it happens; the address catches up when it settles.
  const [shown, setShown] = useState(index);
  const latest = useRef({ status, onChange });
  useEffect(() => {
    latest.current = { status, onChange };
  });

  // Show the column in the address (on first load, or after a dot is tapped elsewhere).
  useEffect(() => {
    const el = scroller.current;
    if (!el || Math.round(el.scrollLeft / el.clientWidth) === index) return;
    el.scrollTo({ left: index * el.clientWidth, behavior: "instant" });
  }, [index]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let settle: number | undefined;
    const onScroll = () => {
      const i = Math.round(el.scrollLeft / el.clientWidth);
      setShown(i);
      clearTimeout(settle);
      settle = window.setTimeout(() => {
        const next = STATUSES[i]?.value;
        if (!next || next === latest.current.status) return;
        latest.current.onChange(next);
        // Scrolled far down a long column? Start the next one at its top.
        const header = top.current?.getBoundingClientRect();
        if (header && header.top < 0) window.scrollBy({ top: header.top, behavior: "instant" });
      }, 120);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      clearTimeout(settle);
    };
  }, []);

  function go(i: number) {
    const el = scroller.current;
    el?.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  }

  return (
    <div className="md:hidden">
      <div ref={top} className="-mt-px" />
      <div
        ref={scroller}
        data-board-scroll
        className="no-scrollbar -mx-4 mt-3 flex snap-x snap-mandatory items-start overflow-x-auto overscroll-x-contain"
      >
        {STATUSES.map(({ value }) => (
          <div
            key={value}
            data-column={value}
            className="flex w-full shrink-0 snap-start snap-always flex-col gap-3 px-4 pt-1"
          >
            {column(value)}
            {count(value) === 0 && (
              <p className="bg-panel border border-line-soft rounded-2xl p-6 text-center text-muted">{empty(value)}</p>
            )}
            <Link
              href="/archive"
              className="bg-panel border border-line-soft mt-3 mb-24 flex min-h-13 items-center gap-3 rounded-2xl px-3"
            >
              <span className="bg-surface/30 border border-line-soft flex size-8 items-center justify-center rounded-md text-muted">
                <ArchiveIcon className="size-4.5" />
              </span>
              <span className="flex-1 font-semibold">Archive</span>
              <span className="text-muted">{archivedCount}</span>
              <ChevronRight className="size-5 text-muted" />
            </Link>
          </div>
        ))}
      </div>

      {/* Column tabs and add button, above the tab bar. Tapping a tab slides to it. */}
      <div className="fixed inset-x-0 bottom-[var(--tabbar)] z-20 flex items-center gap-2.5 bg-gradient-to-t from-panel via-panel to-transparent px-4 pt-6 pb-3 on-backdrop:from-shade/40 on-backdrop:via-shade/25">
        {/* One lens track: each column's icon and count; the shown one is filled with its name. */}
        <LensTrack
          label="Columns"
          className="min-w-0 flex-1"
          value={STATUSES[shown]?.value ?? status}
          onChange={(s) => go(STATUSES.findIndex((x) => x.value === s))}
          options={STATUSES.map((s, i) => {
            const Icon = COLUMN_ICON[s.value];
            return {
              value: s.value,
              ariaLabel: `${s.label}, ${count(s.value)}`,
              icon: <Icon className="size-4" />,
              label: (
                <span className="flex items-center gap-1">
                  {i === shown && <span>{s.label}</span>}
                  <span className={`tabular-nums ${i === shown ? "opacity-75" : ""}`}>{count(s.value)}</span>
                </span>
              ),
            };
          })}
        />
        <button
          type="button"
          aria-label="New card"
          onClick={onAdd}
          className="bg-accent hover:bg-accent-hover text-accent-ink flex size-13 shrink-0 items-center justify-center rounded-md"
        >
          <PlusIcon className="size-6" />
        </button>
      </div>
    </div>
  );
}

function Column({
  status,
  label,
  count,
  dropping,
  children,
  onAdd,
}: {
  status: Status;
  label: string;
  count: number;
  dropping: boolean;
  children: React.ReactNode;
  onAdd?: (title: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  function add() {
    if (text.trim()) onAdd?.(text);
    setText("");
  }

  return (
    <BoardColumn id={status} icon={COLUMN_ICON[status]} label={label} count={count} dropping={dropping}>
      {children}
      {!onAdd ? null : adding ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => {
              add();
              setAdding(false);
            }}
            onKeyDown={(e) => e.key === "Escape" && setAdding(false)}
            placeholder="Card title"
            className="bg-field border border-line w-full rounded-md px-4 py-3 text-base outline-none focus:border-accent"
          />
        </form>
      ) : (
        <AddCardButton onClick={() => setAdding(true)} />
      )}
    </BoardColumn>
  );
}

export function NewCardSheet({
  where,
  onClose,
  onCreate,
  heading = "New card",
  allowPrivate = false,
}: {
  where: string;
  onClose: () => void;
  /** `isPrivate`: the Private switch was on (only with `allowPrivate`). */
  onCreate: (title: string, isPrivate: boolean) => void;
  /** The sheet's title (the Lists layout's New Private Project). */
  heading?: string;
  /** Show a Private switch, so the card is private from the start (the board's New Card). */
  allowPrivate?: boolean;
}) {
  const [title, setTitle] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  return (
    <Sheet open onClose={onClose} title={heading}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) onCreate(title, allowPrivate && isPrivate);
        }}
      >
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What needs doing?"
          enterKeyHint="done"
          className="bg-field border border-line w-full rounded-md px-5 py-3.5 text-lg outline-none focus:border-accent"
        />
        <p className="mt-2 text-sm text-muted">Goes in {where}.</p>
        {allowPrivate && (
          <div className="mt-4 flex items-center gap-3">
            <LockGlyph className="size-[18px] shrink-0 text-muted" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Private</span>
              <span className="block text-sm text-muted">Only you will see it, like a surprise for the other one.</span>
            </span>
            <Switch on={isPrivate} onChange={setIsPrivate} label="Private" />
          </div>
        )}
        <button
          type="submit"
          disabled={!title.trim()}
          className="bg-accent hover:bg-accent-hover text-accent-ink mt-4 min-h-13 w-full rounded-md text-lg font-semibold"
        >
          Add card
        </button>
      </form>
    </Sheet>
  );
}
