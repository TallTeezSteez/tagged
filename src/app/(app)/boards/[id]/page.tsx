"use client";

import { BoardHeader, BoardSummary } from "@/components/board-header";
import { AddCardButton, BoardColumn, WORK_COLUMN_ICON } from "@/components/board-column";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { BoardBackdrop } from "@/components/board-background";
import { BoardSheet } from "@/components/boards/board-sheet";
import { BoardTile } from "@/components/boards/board-tile";
import { BoardCardWindow } from "@/components/boards/board-window";
import { Segmented } from "@/components/segmented";
import { Sheet } from "@/components/sheet";
import { useUndoToast } from "@/components/undo-toast";
import { GearIcon, LockIcon, PlusIcon, SearchIcon, XIcon } from "@/components/icons";
import { daysFromToday } from "@/lib/dates";
import { priorityRank } from "@/lib/types";
import { BOARD_GRID } from "@/lib/card-size";
import { useCardDrag, type DragTarget } from "@/lib/use-card-drag";
import {
  BOARD_COLUMNS,
  boardStepsOf as stepsOf,
  byBoardPriorityThenPosition,
  isBoardCardLate,
  useBoards,
  type BoardStatus,
} from "@/lib/boards";
import { workColor, workStatusLabel } from "@/lib/work-board";

// One of your own boards: a plain card board like Work. Below 1024px
// it shows one column at a time (swipe, or the column tabs at the bottom); the computer layout
// is the five columns side by side.

export default function UserBoardPage() {
  return (
    <Suspense>
      <UserBoardView />
    </Suspense>
  );
}

function UserBoardView() {
  const router = useRouter();
  const params = useSearchParams();
  const { id } = useParams<{ id: string }>();
  const { boards, cards, items, links, loading, userId, actions } = useBoards();
  const board = boards.find((b) => b.id === id);
  // Which column the new card is for (null: no New Card sheet open).
  const [adding, setAdding] = useState<BoardStatus | null>(null);
  const [settings, setSettings] = useState(false);
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+5.5rem)] md:bottom-6");

  // The view lives in the address: column (?s=, phone) and the open card (?c=).
  const status = BOARD_COLUMNS.find((c) => c.value === params.get("s"))?.value ?? "todo";
  const openId = params.get("c");
  const open = cards.find((c) => c.id === openId && c.board_id === id);

  function setView(next: { s?: BoardStatus; c?: string | null }) {
    const q = new URLSearchParams(params.toString());
    if (next.s) q.set("s", next.s);
    if (next.c !== undefined) {
      if (next.c) q.set("c", next.c);
      else q.delete("c");
    }
    const qs = q.toString();
    router.replace(`/boards/${id}${qs ? `?${qs}` : ""}`, { scroll: false });
  }

  const q = search.trim().toLowerCase();
  const inScope = cards.filter(
    (c) => c.board_id === id && !c.archived_at && (!q || `${c.title}\n${c.notes}`.toLowerCase().includes(q)),
  );
  const inStatus = (s: BoardStatus) => inScope.filter((c) => c.status === s).sort(byBoardPriorityThenPosition);

  // Checking a card moves it to Done; unchecking a Done card moves it back to Up Next.
  function toggleDone(cardId: string) {
    const card = cards.find((c) => c.id === cardId)!;
    const column = inStatus(card.status);
    const after = column[column.findIndex((c) => c.id === cardId) + 1]?.id ?? null;
    const to: BoardStatus = card.status === "done" ? "todo" : "done";
    actions.moveCard(cardId, to);
    showToast(`Moved to ${workStatusLabel(to)}`, () => actions.moveCard(cardId, card.status, after));
  }

  // Dragging: a card stays inside its priority group, but can go anywhere within it.
  const others = (s: BoardStatus, cardId: string) => inStatus(s).filter((c) => c.id !== cardId);
  const { ref: boardRef, target: drag } = useCardDrag<BoardStatus>({
    place(cardId, s, index) {
      const rank = priorityRank(cards.find((c) => c.id === cardId)!);
      const list = others(s, cardId);
      const first = list.filter((c) => priorityRank(c) < rank).length;
      const last = list.filter((c) => priorityRank(c) <= rank).length;
      return Math.min(Math.max(index, first), last);
    },
    onDrop(to: DragTarget<BoardStatus>) {
      const before = others(to.status, to.id)[to.index]?.id ?? null;
      actions.moveCard(to.id, to.status, before);
    },
  });

  if (loading) return <p className="on-bg-muted mt-8 text-center text-muted">Loading…</p>;
  if (!board) {
    return (
      <main className="flex min-h-[70dvh] items-center justify-center p-8 text-center text-muted">
        This board isn&apos;t available.
      </main>
    );
  }

  const lateCount = inScope.filter(isBoardCardLate).length;
  const weekCount = inScope.filter(
    (c) => c.status !== "done" && c.due_date && daysFromToday(c.due_date) >= 0 && daysFromToday(c.due_date) < 7,
  ).length;
  const isOwner = board.owner_id === userId;
  const summary = (
    <BoardSummary>
      {lateCount > 0 && <span className="text-err">{lateCount} late</span>}
      {lateCount > 0 && <span aria-hidden>·</span>}
      {weekCount > 0 && <span className="text-warn">{weekCount} due this week</span>}
      {weekCount > 0 && <span aria-hidden>·</span>}
      <span>
        {inScope.length} card{inScope.length === 1 ? "" : "s"}
      </span>
      <span aria-hidden>·</span>
      <span className="font-medium">{board.shared ? "shared" : "only you see this"}</span>
    </BoardSummary>
  );

  function column(s: BoardStatus) {
    const list = inStatus(s);
    const slot = drag?.status === s && (
      <div
        key="drop-slot"
        style={{ height: drag.height }}
        className="rounded-xl drop-slot"
      />
    );
    const rest = drag ? list.filter((c) => c.id !== drag.id) : list;
    const out: React.ReactNode[] = [];
    for (const card of list) {
      if (slot && card.id === rest[drag.index]?.id) out.push(slot);
      out.push(
        <BoardTile
          key={card.id}
          card={card}
          board={board!}
          steps={stepsOf(items, card.id)}
          linkCount={links.filter((l) => l.card_id === card.id).length}
          hidden={card.id === drag?.id}
          onOpen={(cid) => setView({ c: cid })}
          onToggleDone={() => toggleDone(card.id)}
        />,
      );
    }
    if (slot && drag.index >= rest.length) out.push(slot);
    return out;
  }

  const searchBox = (
    <label className="bg-field border border-line flex h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-4 text-muted focus-within:border-accent">
      <SearchIcon className="size-4" />
      <input
        autoFocus
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        aria-label="Search cards"
        placeholder="Search cards and notes"
        className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted"
      />
    </label>
  );

  const searchButton = (
    <button
      type="button"
      aria-label={searching ? "Close search" : "Search cards"}
      aria-pressed={searching}
      data-shortcut="search"
      onClick={() => {
        setSearching((s) => !s);
        setSearch("");
      }}
      className="bg-surface/50 border border-line-soft flex size-11 shrink-0 items-center justify-center rounded-md text-accent"
    >
      {searching ? <XIcon className="size-5" /> : <SearchIcon className="size-5" />}
    </button>
  );

  const settingsButton = (
    <button
      type="button"
      aria-label="Board settings"
      onClick={() => setSettings(true)}
      className="bg-surface/50 border border-line-soft flex size-11 shrink-0 items-center justify-center rounded-md text-accent"
    >
      <GearIcon className="size-5" />
    </button>
  );

  return (
    <div className="flex">
      <BoardBackdrop board="projects" className="min-h-[calc(100dvh-env(safe-area-inset-top))] min-w-0 flex-1">
        <main className="relative mx-auto flex w-full max-w-[146rem] min-w-0 flex-col px-4 pt-5 lg:h-[calc(100dvh-env(safe-area-inset-top))] lg:px-6 lg:pt-8">
          {/* Header */}
          <BoardHeader
            title={
              <>
                <span style={{ background: workColor(board.color) }} className="size-4 shrink-0 rounded-pill" />
                <span className="truncate">{board.name}</span>
                {!board.shared && (
                  <span className="bg-surface/50 border border-line-soft hidden h-[26px] items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold text-ink/80 lg:inline-flex">
                    <LockIcon className="size-3.5" /> Private
                  </span>
                )}
              </>
            }
            summary={summary}
            actions={
              <>
                <div className="hidden shrink-0 items-center gap-2.5 lg:flex">
                  {searching ? <div className="w-64">{searchBox}</div> : null}
                  {searchButton}
                  {isOwner && settingsButton}
                  <button
                    type="button"
                    onClick={() => setAdding("backlog")}
                    data-shortcut="new"
                    className="bg-accent hover:bg-accent-hover text-accent-ink flex h-11 items-center gap-2 rounded-md pr-5 pl-4 font-semibold"
                  >
                    <PlusIcon /> New Card
                  </button>
                </div>
                <div className="flex shrink-0 gap-2 lg:hidden">
                  {searchButton}
                  {isOwner && settingsButton}
                </div>
              </>
            }
          />

          <div className="lg:hidden">{searching && <div className="mt-3 flex">{searchBox}</div>}</div>

          <div ref={boardRef} className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
            <PhoneColumns
              status={status}
              onChange={(s) => setView({ s })}
              count={(s) => inStatus(s).length}
              column={column}
              empty={(s) => (q ? `Nothing in ${workStatusLabel(s)} matches.` : (BOARD_COLUMNS.find((c) => c.value === s)?.emptyBody ?? ""))}
              onAdd={() => setAdding(status === "todo" ? "backlog" : status)}
            />

            {/* Computer: all columns side by side. When they don't fit, the board scrolls sideways. */}
            <div data-board-scroll className="board-scroll mt-5 hidden min-h-0 flex-1 overflow-x-auto pb-3 lg:block">
              <div className={BOARD_GRID}>
                {BOARD_COLUMNS.map((col) => {
                  const count = inStatus(col.value).length;
                  return (
                    <BoardColumn
                      key={col.value}
                      id={col.value}
                      icon={WORK_COLUMN_ICON[col.value]}
                      label={col.label}
                      count={count}
                      dropping={drag?.status === col.value}
                      note={col.value === "waiting" ? "On others" : undefined}
                    >
                      {column(col.value)}
                      {count === 0 && !drag && (
                        <div className="flex flex-col items-center gap-1.5 rounded-lg border-[1.5px] border-dashed border-muted/40 px-4 py-6 text-center">
                          <span className="text-[12.5px] leading-snug text-muted">
                            {q ? "Nothing in this column matches." : col.emptyBody}
                          </span>
                        </div>
                      )}
                      <AddCardButton
                        onClick={() => setAdding(col.value === "todo" ? "backlog" : col.value)}
                        label={`Add card to ${col.label}`}
                        data-add-status={col.value}
                      />
                    </BoardColumn>
                  );
                })}
              </div>
            </div>
          </div>

          {adding && (
            <NewCardSheet
              boardId={board.id}
              status={adding}
              onClose={() => setAdding(null)}
              onCreate={(cid) => {
                setAdding(null);
                setView({ c: cid });
              }}
            />
          )}
          {settings && (
            <BoardSheet
              board={board}
              onClose={() => setSettings(false)}
              onDeleted={() => {
                setSettings(false);
                router.replace("/projects");
              }}
            />
          )}
        </main>
      </BoardBackdrop>
      {toast}
      {open && <BoardCardWindow key={open.id} card={open} board={board} onClose={() => setView({ c: null })} />}
    </div>
  );
}

/** + New Card: a title, then the card opens to fill in the rest. */
function NewCardSheet({
  boardId,
  status,
  onClose,
  onCreate,
}: {
  boardId: string;
  status: BoardStatus;
  onClose: () => void;
  onCreate: (id: string) => void;
}) {
  const { actions } = useBoards();
  const [title, setTitle] = useState("");
  const ready = title.trim().length > 0;

  return (
    <Sheet open title={`New card · ${workStatusLabel(status)}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onCreate(actions.createCard(boardId, { title, status }));
        }}
      >
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What needs doing?"
          aria-label="Card title"
          enterKeyHint="done"
          className="bg-field border border-line w-full rounded-lg px-4 py-3.5 text-lg font-semibold outline-none"
        />
        <div className="mt-6 flex justify-end gap-2.5">
          <button type="button" onClick={onClose} className="bg-surface/50 border border-line-soft h-11 rounded-md px-5 font-semibold">
            Cancel
          </button>
          <button type="submit" disabled={!ready} className="bg-accent hover:bg-accent-hover text-accent-ink h-11 rounded-md px-5 font-semibold">
            Add card
          </button>
        </div>
      </form>
    </Sheet>
  );
}

/**
 * The phone and tablet board: every column side by side, one screen wide each, snapping
 * into place as you swipe (like the Projects board). The column tabs and the + button sit
 * above the tab bar and follow the swipe. The shown column is kept in the address (?s=).
 */
function PhoneColumns({
  status,
  onChange,
  count,
  column,
  empty,
  onAdd,
}: {
  status: BoardStatus;
  onChange: (status: BoardStatus) => void;
  count: (status: BoardStatus) => number;
  column: (status: BoardStatus) => React.ReactNode;
  empty: (status: BoardStatus) => string;
  onAdd: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const shown = BOARD_COLUMNS.findIndex((c) => c.value === status);
  // The address changed (a tab was tapped, or the page opened): bring that column into view.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const left = Math.max(shown, 0) * el.clientWidth;
    if (Math.abs(el.scrollLeft - left) > 4) el.scrollTo({ left, behavior: "auto" });
    // Only when the column changes from outside; swiping updates the address itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const i = Math.max(0, Math.min(BOARD_COLUMNS.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
        if (BOARD_COLUMNS[i].value !== status) onChange(BOARD_COLUMNS[i].value);
      }, 120);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      el.removeEventListener("scroll", onScroll);
    };
  }, [status, onChange]);

  return (
    <div className="lg:hidden">
      <div
        ref={scroller}
        data-board-scroll
        className="no-scrollbar -mx-4 mt-3 flex snap-x snap-mandatory items-start overflow-x-auto overscroll-x-contain"
      >
        {BOARD_COLUMNS.map((col) => (
          <div
            key={col.value}
            data-column={col.value}
            className="flex w-full shrink-0 snap-start snap-always flex-col gap-3 px-4 pt-1 pb-40"
          >
            <h2 className="on-bg text-[17px] font-semibold">{col.label}</h2>
            <div data-column-scroll className="flex flex-col gap-3 *:shrink-0">
              {column(col.value)}
            </div>
            {count(col.value) === 0 && (
              <p className="rounded-lg border border-dashed border-line p-6 text-center text-muted">{empty(col.value)}</p>
            )}
          </div>
        ))}
      </div>

      <div className="fixed inset-x-0 bottom-[var(--tabbar)] z-20 flex items-center gap-3 bg-gradient-to-t from-panel via-panel to-transparent px-4 pt-6 pb-3 on-backdrop:from-shade/40 on-backdrop:via-shade/25">
        <Segmented
          className="flex-1"
          value={status}
          onChange={onChange}
          options={BOARD_COLUMNS.map((c) => ({
            value: c.value,
            label: (
              <span className="flex flex-col items-center text-[12px] leading-tight">
                {c.label}
                <span className="text-xs font-medium opacity-70">{count(c.value)}</span>
              </span>
            ),
          }))}
        />
        <button
          type="button"
          aria-label="New card"
          onClick={onAdd}
          className="bg-accent hover:bg-accent-hover text-accent-ink flex size-14 shrink-0 items-center justify-center rounded-md"
        >
          <PlusIcon className="size-7" />
        </button>
      </div>
    </div>
  );
}
