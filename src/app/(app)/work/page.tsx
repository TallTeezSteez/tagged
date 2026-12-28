"use client";

import { WorkAreaMark } from "@/components/area-icon";
import { NewAreaSheet } from "@/components/new-area-sheet";
import { BoardHeader, BoardSummary } from "@/components/board-header";
import { AddCardButton, ArchiveAllButton, BoardColumn, WORK_COLUMN_ICON } from "@/components/board-column";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { BoardBackdrop } from "@/components/board-background";
import { Segmented } from "@/components/segmented";
import { Sheet } from "@/components/sheet";
import { useUndoToast } from "@/components/undo-toast";
import { ChevronDown, FolderIcon, LockIcon, PlusIcon, SearchIcon, XIcon } from "@/components/icons";
import { OwnerAvatar } from "@/components/work/work-bits";
import { WorkDueSoon } from "@/components/work/work-due-soon";
import { WorkTile } from "@/components/work/work-tile";
import { WorkCardWindow } from "@/components/work/work-window";
import { EmptyPane, SplitPane } from "@/components/project/list-pane";
import { WORK_INBOX_PANE, WorkCapturePane } from "@/components/work/work-desk";
import { useIsDesktop } from "@/components/card/window";
import { WORK_LISTS, WorkLists, type WorkListKey } from "@/components/work/work-lists";
import { useProjectsLayout } from "@/lib/projects-view";
import { daysFromToday } from "@/lib/dates";
import { useIsOwner } from "@/lib/use-is-owner";
import { priorityRank } from "@/lib/types";
import { BOARD_GRID } from "@/lib/card-size";
import { useCardDrag, type DragTarget } from "@/lib/use-card-drag";
import {
  WORK_COLUMNS,
  byWorkPriorityThenPosition,
  isLate,
  stepsOf,
  useWorkBoard,
  workColor,
  workStatusLabel,
  type WorkPerson,
  type WorkStatus,
} from "@/lib/work-board";

type WorkAreaLike = { color: string; emoji?: string | null };

// The Work board: the owner's private board for his work. Only the owner's
// login can see it; the data is locked to his login in the database too. Below 1024px it
// shows one column at a time (swipe, or the column tabs at the bottom); the computer
// layout is the five columns side by side.

export default function WorkPage() {
  const isOwner = useIsOwner();
  if (isOwner === null) return null;
  if (!isOwner) {
    return (
      <main className="flex min-h-[70dvh] items-center justify-center p-8 text-center text-muted">
        This page isn&apos;t available.
      </main>
    );
  }
  return (
    <Suspense>
      <WorkBoard />
    </Suspense>
  );
}

function WorkBoard() {
  const router = useRouter();
  const params = useSearchParams();
  const { areas, people, cards, items, links, loading, actions } = useWorkBoard();
  // Which column the new card is for (null: no New Card sheet open).
  const [adding, setAdding] = useState<WorkStatus | null>(null);
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+5.5rem)] md:bottom-6 lg:bottom-[68px]");
  const layout = useProjectsLayout();
  const desktop = useIsDesktop();

  // The view lives in the address, like the Projects board: column (?s=, phone), Area (?a=),
  // owner (?o=, a person's id or "leads"), and the open card (?c=).
  const status = WORK_COLUMNS.find((c) => c.value === params.get("s"))?.value ?? "todo";
  const areaId = params.get("a");
  const area = areas.find((a) => a.id === areaId);
  const ownerParam = params.get("o");
  const ownerPerson = people.find((p) => p.id === ownerParam);
  const leadsOnly = ownerParam === "leads";
  const openId = params.get("c");
  const open = cards.find((c) => c.id === openId);

  /** Sets address keys and drops the menu's one-time ones (`new`, `add`). */
  function goTo(next: Record<string, string>, drop: string[]) {
    const q = new URLSearchParams(params.toString());
    for (const key of drop) q.delete(key);
    for (const [key, value] of Object.entries(next)) q.set(key, value);
    const qs = q.toString();
    router.replace(`/work${qs ? `?${qs}` : ""}`, { scroll: false });
  }
  const clearAdd = useCallback(() => {
    const q = new URLSearchParams(params.toString());
    if (!q.has("add") && !q.has("new")) return;
    q.delete("add");
    q.delete("new");
    const qs = q.toString();
    router.replace(`/work${qs ? `?${qs}` : ""}`, { scroll: false });
  }, [params, router]);

  function setView(next: { s?: WorkStatus; a?: string | null; o?: string | null; c?: string | null }) {
    const q = new URLSearchParams(params.toString());
    if (next.s) q.set("s", next.s);
    for (const key of ["a", "o", "c"] as const) {
      const value = next[key];
      if (value === undefined) continue;
      if (value) q.set(key, value);
      else q.delete(key);
    }
    const qs = q.toString();
    router.replace(`/work${qs ? `?${qs}` : ""}`, { scroll: false });
  }

  const q = search.trim().toLowerCase();
  const inScope = cards.filter(
    (c) =>
      !c.archived_at &&
      (!areaId || c.area_id === areaId) &&
      (!ownerParam ||
        (leadsOnly ? people.find((p) => p.id === c.owner_id)?.is_lead : c.owner_id === ownerParam)) &&
      (!q || `${c.title}\n${c.notes}`.toLowerCase().includes(q)),
  );
  const inStatus = (s: WorkStatus) => inScope.filter((c) => c.status === s).sort(byWorkPriorityThenPosition);

  const lateCount = inScope.filter(isLate).length;
  const weekCount = inScope.filter(
    (c) => c.status !== "done" && c.due_date && daysFromToday(c.due_date) >= 0 && daysFromToday(c.due_date) < 7,
  ).length;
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
      <span className="font-medium">only you see this</span>
    </BoardSummary>
  );

  // Checking a card moves it to Done; unchecking a Done card moves it back to Up Next.
  function toggleDone(id: string) {
    const card = cards.find((c) => c.id === id)!;
    const column = inStatus(card.status);
    const after = column[column.findIndex((c) => c.id === id) + 1]?.id ?? null;
    const to: WorkStatus = card.status === "done" ? "todo" : "done";
    actions.moveCard(id, to);
    showToast(`Moved to ${workStatusLabel(to)}`, () => actions.moveCard(id, card.status, after));
  }

  // Archive all in Done: archives the Done cards the board is showing (follows the filters
  // and search), with an Undo that puts them all back.
  function archiveAll(ids: string[]) {
    actions.archiveCards(ids);
    showToast(`Archived ${ids.length} card${ids.length === 1 ? "" : "s"}`, () => actions.unarchiveCards(ids));
  }

  // Dragging: a card stays inside its priority group, but can go anywhere within it.
  const others = (s: WorkStatus, id: string) => inStatus(s).filter((c) => c.id !== id);
  const { ref: boardRef, target: drag } = useCardDrag<WorkStatus>({
    place(id, s, index) {
      const rank = priorityRank(cards.find((c) => c.id === id)!);
      const list = others(s, id);
      const first = list.filter((c) => priorityRank(c) < rank).length;
      const last = list.filter((c) => priorityRank(c) <= rank).length;
      return Math.min(Math.max(index, first), last);
    },
    onDrop(to: DragTarget<WorkStatus>) {
      const before = others(to.status, to.id)[to.index]?.id ?? null;
      actions.moveCard(to.id, to.status, before);
    },
  });

  function column(s: WorkStatus) {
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
    if (s === "done" && list.length > 0 && !drag) {
      out.push(<ArchiveAllButton key="archive-all" count={list.length} onClick={() => archiveAll(list.map((c) => c.id))} />);
    }
    for (const card of list) {
      if (slot && card.id === rest[drag.index]?.id) out.push(slot);
      out.push(
        <WorkTile
          key={card.id}
          card={card}
          area={areas.find((a) => a.id === card.area_id)}
          owner={people.find((p) => p.id === card.owner_id)}
          steps={stepsOf(items, card.id)}
          linkCount={links.filter((l) => l.card_id === card.id).length}
          hidden={card.id === drag?.id}
          onOpen={(id) => setView({ c: id })}
          onToggleDone={() => toggleDone(card.id)}
        />,
      );
    }
    if (slot && drag.index >= rest.length) out.push(slot);
    return out;
  }

  const regulars = people.filter((p) => !p.is_lead);
  const leads = people.filter((p) => p.is_lead);
  const areaChips = [
    { id: null as string | null, name: "All", color: null as string | null, area: null as WorkAreaLike | null, count: cards.filter((c) => !c.archived_at).length },
    ...areas.map((a) => ({
      id: a.id as string | null,
      name: a.name,
      color: workColor(a.color) as string | null,
      area: a as WorkAreaLike | null,
      count: cards.filter((c) => !c.archived_at && c.area_id === a.id).length,
    })),
  ];
  const where = [area?.name, ownerPerson?.name ?? (leadsOnly ? "Leads" : null)].filter(Boolean).join(", ");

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

  // The Lists layout (the same per-device setting as Projects): Work's lists, like Personal.
  if (layout === "lists") {
    // Work's Dashboard is gone: an old `?l=review`
    // link lands on Home, which is Today on a computer.
    const asked: WorkListKey = [...WORK_LISTS, "inbox", "matrix"].includes(params.get("l") ?? "")
      ? (params.get("l") as WorkListKey)
      : params.get("l") === "area" && area
        ? "area"
        : "home";
    const view: WorkListKey = desktop && asked === "home" ? "today" : asked;
    const lists = (phone: boolean) => (
      <WorkLists
        view={view}
        areaId={areaId}
        search={params.get("q") ?? ""}
        phone={phone}
        onOpen={(id) => setView({ c: id })}
        onNew={() => setAdding("backlog")}
        onToast={showToast}
        startCapture={params.get("add") === "capture"}
        onCaptureStarted={clearAdd}
      />
    );
    // Two panes on a computer, like Personal's lists: every Work list
    // and Area, with the card on the right instead of in a window. The Inbox too since 2026-11-19
    //: one click opens a capture on the right (`?c=in:<id>`).
    // The Matrix fills the width and opens a card in its window, like Personal's.
    const paned = desktop && view !== "home" && view !== "matrix";
    const captureId = openId?.startsWith(WORK_INBOX_PANE) ? openId.slice(WORK_INBOX_PANE.length) : null;
    const page = (
        <BoardBackdrop board="work" className="min-h-[calc(100dvh-env(safe-area-inset-top))] min-w-0 flex-1">
          {/* As wide as Personal's lists on a computer (up to 1320px): every list, and the Inbox's two panes. */}
          <main className={`relative mx-auto w-full max-w-[760px] min-w-0 px-4 pt-3 pb-36 md:px-6 md:pt-8 ${view === "matrix" ? "md:max-w-none lg:px-10" : "lg:max-w-[1320px] lg:pr-12 lg:pl-[102px]"}`}>
            {view === "home" ? (
              <>
                {/* Phone: Work Home (the lists, then the cards and Areas); tablet: the lists card and
                    the Areas, like Personal's tablet Home. */}
                <div className="md:hidden">{lists(true)}</div>
                <div className="max-md:hidden">{lists(false)}</div>
              </>
            ) : (
              lists(false)
            )}
            {(adding || params.get("new") === "1") && (
              <NewCardSheet
                status={adding ?? "backlog"}
                areaId={view === "area" && area ? area.id : null}
                ownerId={null}
                onClose={() => {
                  setAdding(null);
                  clearAdd();
                }}
                onCreate={(id) => {
                  setAdding(null);
                  goTo({ c: id }, ["new"]);
                }}
              />
            )}
            {/* The computer menu's + New → New Area (`?add=area`), like Personal's. */}
            {params.get("add") === "area" && (
              <NewAreaSheet
                onClose={clearAdd}
                onCreate={(name) => {
                  const id = actions.createArea(name);
                  router.replace(id ? `/work?l=area&a=${id}` : "/work", { scroll: false });
                }}
              />
            )}
          </main>
        </BoardBackdrop>
    );
    return (
      <div className="flex">
        {paned ? (
          <SplitPane left={page} empty={!open && !captureId} onClose={() => setView({ c: null })}>
            {open ? (
              <WorkCardWindow key={open.id} card={open} pane onClose={() => setView({ c: null })} />
            ) : captureId ? (
              <WorkCapturePane key={captureId} id={captureId} onClose={() => setView({ c: null })} onOpenCard={(id) => setView({ c: id })} onToast={showToast} />
            ) : (
              <EmptyPane text={view === "inbox" ? "Click a capture to open it here" : "Click a card to open it here"} />
            )}
          </SplitPane>
        ) : (
          page
        )}
        {toast}
        {open && !paned && <WorkCardWindow key={open.id} card={open} onClose={() => setView({ c: null })} />}
      </div>
    );
  }

  return (
    <div className="flex">
      <BoardBackdrop board="work" className="min-h-[calc(100dvh-env(safe-area-inset-top))] min-w-0 flex-1">
        <main className="relative mx-auto flex w-full max-w-[146rem] min-w-0 flex-col px-4 pt-5 lg:h-[calc(100dvh-env(safe-area-inset-top))] lg:px-6 lg:pt-8">
          {/* Header */}
          <BoardHeader
            eyebrow={area || ownerPerson || leadsOnly ? "Projects" : undefined}
            title={
              area ? (
                <>
                  <WorkAreaMark area={area} size={24} dot="size-4 rounded-pill" />
                  <span className="truncate">{area.name}</span>
                </>
              ) : (
                <>
                  Projects
                  <span className="bg-surface/50 border border-line-soft hidden h-[26px] items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold text-ink/80 lg:inline-flex">
                    <LockIcon className="size-3.5" /> Private
                  </span>
                </>
              )
            }
            summary={summary}
            actions={
              <>
                <div className="hidden shrink-0 items-center gap-2.5 lg:flex">
                  <OwnerFilter
                    regulars={regulars}
                    leads={leads}
                    value={ownerParam}
                    onChange={(o) => setView({ o })}
                  />
                  {searching ? <div className="w-64">{searchBox}</div> : null}
                  {searchButton}
                  <button
                    type="button"
                    onClick={() => setAdding("backlog")}
                    data-shortcut="new"
                    className="bg-accent hover:bg-accent-hover text-accent-ink flex h-11 items-center gap-2 rounded-md pr-5 pl-4 font-semibold"
                  >
                    <PlusIcon /> New Card
                  </button>
                </div>
                <div className="shrink-0 lg:hidden">{searchButton}</div>
              </>
            }
          />

          {/* Phone and tablet: search, whose cards, and Areas */}
          <div className="lg:hidden">
            {searching && <div className="mt-3 flex">{searchBox}</div>}
            <div className="no-scrollbar -mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4">
              <OwnerChips regulars={regulars} leads={leads} value={ownerParam} onChange={(o) => setView({ o })} />
            </div>
            <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4">
              {areaChips.map((ch) => {
                const active = (ch.id ?? null) === (areaId && area ? areaId : null);
                return (
                  <button
                    key={ch.id ?? "all"}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setView({ a: ch.id })}
                    className={`flex min-h-10 shrink-0 items-center gap-2 rounded-pill px-3.5 text-[13.5px] ${
                      active ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface/50 border border-line-soft font-semibold"
                    }`}
                  >
                    {ch.area ? <WorkAreaMark area={ch.area} size={14} dot="size-[7px] rounded-pill" /> : <FolderIcon className="size-4" />}
                    {ch.name}
                    <span className={active ? "opacity-75" : "text-muted"}>{ch.count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <p className="on-bg-muted mt-8 text-center text-muted">Loading…</p>
          ) : (
            <div ref={boardRef} className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
              <PhoneColumns
                status={status}
                onChange={(s) => setView({ s })}
                count={(s) => inStatus(s).length}
                column={column}
                empty={(s) =>
                  where || q
                    ? `Nothing in ${workStatusLabel(s)}${where ? ` for ${where}` : ""}.`
                    : (WORK_COLUMNS.find((c) => c.value === s)?.emptyBody ?? "")
                }
                onAdd={() => setAdding(status === "todo" ? "backlog" : status)}
              />

              {/* Computer: all columns side by side. When they don't fit, the board scrolls sideways. */}
              <div data-board-scroll className="board-scroll mt-5 hidden min-h-0 flex-1 overflow-x-auto pb-3 lg:block">
                <div className={BOARD_GRID}>
                  {WORK_COLUMNS.map((col) => {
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
                              {where || q ? "Nothing in this column matches." : col.emptyBody}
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
          )}

          {adding && (
            <NewCardSheet
              status={adding}
              areaId={areaId && area ? areaId : null}
              ownerId={ownerPerson?.id ?? null}
              onClose={() => setAdding(null)}
              onCreate={(id) => {
                setAdding(null);
                setView({ c: id });
              }}
            />
          )}
        </main>
      </BoardBackdrop>
      {toast}
      <WorkDueSoon onOpen={(id) => setView({ c: id })} />
      {open && <WorkCardWindow key={open.id} card={open} onClose={() => setView({ c: null })} />}
    </div>
  );
}

/** The computer's owner filter: a lens track (All, each owner with a small avatar, Leads ▾). */
function OwnerFilter({
  regulars,
  leads,
  value,
  onChange,
}: {
  regulars: WorkPerson[];
  leads: WorkPerson[];
  value: string | null;
  onChange: (owner: string | null) => void;
}) {
  const [menu, setMenu] = useState(false);
  const leadActive = value === "leads" || leads.some((l) => l.id === value);
  const pill = (active: boolean) =>
    `flex h-9 items-center gap-1.5 rounded-pill px-3 text-[13.5px] whitespace-nowrap ${
      active ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "font-semibold text-ink/80 hover:text-ink"
    }`;
  return (
    <div role="group" aria-label="Owner" className="bg-surface/50 border border-line-soft relative flex items-center gap-0.5 rounded-pill p-[3px]">
      <button type="button" aria-pressed={!value} onClick={() => onChange(null)} className={pill(!value)}>
        All
      </button>
      {regulars.map((p) => (
        <button key={p.id} type="button" aria-pressed={value === p.id} onClick={() => onChange(p.id)} className={`${pill(value === p.id)} pl-1`}>
          <OwnerAvatar person={p} className="size-6 text-[9px]" />
          {p.name}
        </button>
      ))}
      {leads.length > 0 && (
        <>
          <button
            type="button"
            aria-pressed={leadActive}
            aria-expanded={menu}
            onClick={() => setMenu((m) => !m)}
            className={pill(leadActive)}
          >
            {value && leads.some((l) => l.id === value) ? leads.find((l) => l.id === value)!.name : "Leads"}
            <ChevronDown className="size-3.5" />
          </button>
          {menu && (
            <>
              <button type="button" aria-label="Close menu" tabIndex={-1} onClick={() => setMenu(false)} className="fixed inset-0 z-10 cursor-default" />
              <div role="menu" className="menu absolute top-12 right-0 z-20 w-56">
                {[{ id: "leads", name: "All leads", p: null as WorkPerson | null }, ...leads.map((l) => ({ id: l.id, name: l.name, p: l }))].map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      onChange(o.id);
                    }}
                    className={value === o.id ? "on" : ""}
                  >
                    {o.p && <OwnerAvatar person={o.p} className="size-6 text-[9px]" />}
                    {o.name}
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** The phone's owner chips: All, each owner, and Leads (which opens a sheet of leads). */
function OwnerChips({
  regulars,
  leads,
  value,
  onChange,
}: {
  regulars: WorkPerson[];
  leads: WorkPerson[];
  value: string | null;
  onChange: (owner: string | null) => void;
}) {
  const [sheet, setSheet] = useState(false);
  const leadActive = value === "leads" || leads.some((l) => l.id === value);
  const chip = (active: boolean) =>
    `flex h-10 shrink-0 items-center gap-1.5 rounded-md px-3.5 text-[13.5px] ${active ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface/50 border border-line-soft font-semibold"}`;
  return (
    <>
      <button type="button" aria-pressed={!value} onClick={() => onChange(null)} className={chip(!value)}>
        All
      </button>
      {regulars.map((p) => (
        <button key={p.id} type="button" aria-pressed={value === p.id} onClick={() => onChange(p.id)} className={`${chip(value === p.id)} pl-1.5`}>
          <OwnerAvatar person={p} className="size-6 text-[9px]" />
          {p.name}
        </button>
      ))}
      {leads.length > 0 && (
        <button type="button" aria-pressed={leadActive} onClick={() => setSheet(true)} className={chip(leadActive)}>
          {value && leads.some((l) => l.id === value) ? leads.find((l) => l.id === value)!.name : "Leads"}
          <ChevronDown className="size-3.5" />
        </button>
      )}
      {sheet && (
        <Sheet open title="Leads" onClose={() => setSheet(false)}>
          <div className="flex flex-col gap-1">
            {[{ id: "leads", name: "All leads" }, ...leads].map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={value === o.id}
                onClick={() => {
                  setSheet(false);
                  onChange(o.id);
                }}
                className={`flex min-h-12 items-center rounded-lg px-4 text-left text-[16px] font-semibold ${value === o.id ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/50 border border-line-soft"}`}
              >
                {o.name}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}

/** + New Card: a title, an Area and an owner, then the card opens to fill in the rest. */
function NewCardSheet({
  status,
  areaId,
  ownerId,
  onClose,
  onCreate,
}: {
  status: WorkStatus;
  areaId: string | null;
  ownerId: string | null;
  onClose: () => void;
  onCreate: (id: string) => void;
}) {
  const { areas, people, actions } = useWorkBoard();
  const [title, setTitle] = useState("");
  const [area, setArea] = useState<string | null>(areaId);
  const [owner, setOwner] = useState<string | null>(ownerId);
  const ready = title.trim().length > 0;

  function create() {
    if (!ready) return;
    onCreate(actions.createCard({ title, status, area_id: area, owner_id: owner }));
  }

  return (
    <Sheet open title={`New card · ${workStatusLabel(status)}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create();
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
        <h3 className="mt-4 mb-2 text-sm font-semibold text-muted">Area</h3>
        <div className="flex flex-wrap gap-2">
          {[{ id: null as string | null, name: "None", color: "", emoji: null as string | null }, ...areas].map((a) => (
            <button
              key={a.id ?? "none"}
              type="button"
              aria-pressed={area === a.id}
              onClick={() => setArea(a.id)}
              className={`flex min-h-10 items-center gap-2 rounded-md px-4 text-[14px] ${area === a.id ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface/50 border border-line-soft font-semibold"}`}
            >
              {a.id && <WorkAreaMark area={a} size={14} dot="size-2 rounded-pill" />}
              {a.name}
            </button>
          ))}
        </div>
        <h3 className="mt-4 mb-2 text-sm font-semibold text-muted">Owner</h3>
        <div className="flex flex-wrap gap-2">
          {[null, ...people].map((p) => (
            <button
              key={p?.id ?? "none"}
              type="button"
              aria-pressed={owner === (p?.id ?? null)}
              onClick={() => setOwner(p?.id ?? null)}
              className={`flex min-h-10 items-center gap-1.5 rounded-pill px-3.5 text-[14px] ${
                owner === (p?.id ?? null) ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface/50 border border-line-soft font-semibold"
              }`}
            >
              {p && <OwnerAvatar person={p} className="size-5 text-[8px]" />}
              {p?.name ?? "None"}
            </button>
          ))}
        </div>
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
  status: WorkStatus;
  onChange: (status: WorkStatus) => void;
  count: (status: WorkStatus) => number;
  column: (status: WorkStatus) => React.ReactNode;
  empty: (status: WorkStatus) => string;
  onAdd: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const shown = WORK_COLUMNS.findIndex((c) => c.value === status);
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
        const i = Math.max(0, Math.min(WORK_COLUMNS.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
        if (WORK_COLUMNS[i].value !== status) onChange(WORK_COLUMNS[i].value);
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
        {WORK_COLUMNS.map((col) => (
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
          options={WORK_COLUMNS.map((c) => ({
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

