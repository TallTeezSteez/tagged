"use client";

// Work mode's lists in Things' look, the same as Personal's (`DeskToday`, `DeskUpcoming`,
// `DeskAnytime`, `DeskSomeday`, `DeskLogbook` and `InboxDesk` in projects/lists.tsx; matched
// 2026-11-02, so the two modes look and work the same): plain rows (a pie for
// cards, a box for Area to-dos), Area headers (cube, emoji, name over a hairline) and the
// list's icon before its title. Work's Dashboard was removed 2026-11-16, like Personal's.
// One tap picks a row out, a double tap opens it.

import Link from "next/link";
import { usePaneIs } from "@/lib/in-pane";
import { Fragment, useEffect, useState } from "react";
import { useListView } from "@/lib/list-view";
import { addDays, daysFromToday, fromISO, shortDate, toISO, todayISO } from "@/lib/dates";
import { bestGuesses, domainOf } from "@/lib/inbox";
import { stepsOf, useWorkBoard, workActivityLine, workColor, type WorkActivity, type WorkArea, type WorkCard, type WorkInboxItem, type WorkTodo } from "@/lib/work-board";
import { ListViewMenus, type MoreItem } from "@/components/project/list-view-menus";
import { ORDER_LISTS, WORK_AREA_GROUPS, WORK_GROUPS, nativeGroup, type ListView } from "@/lib/list-view";
import { createClient } from "@/lib/supabase/client";
import { Sheet } from "@/components/sheet";
import { historyTimestamp } from "@/lib/dates";
import { CountSquare, DueLabel, ListIcon, Pie, dueBits } from "@/components/ios";
import { WorkAreaMark } from "@/components/area-icon";
import { PopMenu } from "@/components/project/pop-menu";
import { StarGlyph, StepWhenTag, SwipeRow, TODAY_STAR } from "@/components/project/when";
import { useDoubleTap } from "@/lib/double-tap";
import { OwnerAvatar } from "./work-bits";

const open = (c: WorkCard) => !c.archived_at && c.status !== "done";
type Toast = (label: string, undo: () => void) => void;

/** A list's title with its icon before it, like Personal's `PageTitle`. */
export function WorkPageTitle({ title, icon, count, right }: { title: string; icon?: string; count?: number; right?: React.ReactNode }) {
  return (
    <div className="px-1">
      <div className={`flex gap-2.5 ${icon ? "items-center lg:gap-2" : "items-baseline"}`}>
        {icon && <ListIcon list={icon} size={36} />}
        <h1 className={`on-bg min-w-0 truncate text-[28px] leading-9 font-semibold ${icon ? "" : "lg:text-[26px]"} ${right ? "flex-1" : ""}`}>{title}</h1>
        {count !== undefined && <span className="on-bg-muted text-[17px] font-semibold text-muted">{count}</span>}
        {right}
      </div>
    </div>
  );
}

/** Things' cube in a Work Area's color. */
export function WorkCube({ area, className = "size-[22px]" }: { area: WorkArea; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} style={{ color: workColor(area.color) }} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
      <path d="M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" />
      <path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" />
    </svg>
  );
}

export type WorkRowKit = ReturnType<typeof useWorkRows>;

/** The plain rows every Work list shares (Personal's `useDeskRows`): a card with its pie (tap
 *  the pie to mark it done, with Undo), ★ or its day, the title, its open steps in a square,
 *  its owner and a red late pill; an Area to-do with its box; and Area headers. Swipe a row
 *  right for When. `lit` / `onTap` come from the list so the toolbar's When and Move act on
 *  the row picked out. */
export function useWorkRows({
  lit,
  onTap,
  onOpenCard,
  onOpenTodo,
  onWhenCard,
  onWhenTodo,
  onToast,
}: {
  lit: string | null;
  onTap: (e: React.MouseEvent, kind: "card" | "todo", id: string, open: () => void) => void;
  onOpenCard: (id: string) => void;
  onOpenTodo: (t: WorkTodo) => void;
  onWhenCard?: (c: WorkCard) => void;
  onWhenTodo?: (t: WorkTodo) => void;
  onToast: Toast;
}) {
  const { items, people, actions } = useWorkBoard();
  // The card open on the right stays highlighted.
  const paneIs = usePaneIs();
  const row = "flex h-11 items-center gap-[9px] rounded-sm px-1 lg:h-[35px]";
  const title = "on-bg min-w-0 truncate text-[17px] lg:text-[18px]";
  const today = todayISO();
  const cardRow = (c: WorkCard, opts: { someday?: boolean; date?: boolean } = {}) => {
    const st = stepsOf(items, c.id);
    const left = st.filter((x) => !x.done).length;
    const due = dueBits({ due_date: c.due_date, status: c.status === "done" ? "done" : "todo" });
    const owner = people.find((p) => p.id === c.owner_id);
    return (
      <SwipeRow key={c.id} onWhen={onWhenCard && c.status !== "done" ? () => onWhenCard(c) : undefined}>
        <div className={`${row} ${lit === c.id || paneIs(c.id) ? "bg-surface" : ""}`}>
          <button
            type="button"
            aria-label={`Mark ${c.title} done`}
            onClick={() => {
              actions.moveCard(c.id, "done");
              onToast(`${c.title} done`, () => actions.moveCard(c.id, c.status));
            }}
            className="flex w-5 shrink-0 justify-center [&_svg]:size-5"
          >
            {opts.someday ? (
              <svg viewBox="0 0 20 20" className="size-5 text-overlay" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2.6 2.4" aria-hidden>
                <circle cx="10" cy="10" r="8.6" />
              </svg>
            ) : (
              <Pie fraction={st.length ? st.filter((x) => x.done).length / st.length : 0} late={due?.tone === "late"} size={20} />
            )}
          </button>
          <button type="button" onClick={(e) => onTap(e, "card", c.id, () => onOpenCard(c.id))} className="flex min-w-0 flex-1 items-center gap-[9px] self-stretch text-left">
            {!opts.date && c.when_on && c.when_on <= today && (
              <span aria-label="In Today" className="-mr-1.5 flex shrink-0 lg:-mr-1">
                <StarGlyph className={TODAY_STAR} />
              </span>
            )}
            <span className={`${title} font-semibold capitalize`}>{c.title}</span>
            {left > 0 && <CountSquare n={left} label={`${left} steps left`} />}
            <span className="flex-1" />
            {c.status === "waiting" && <span className="shrink-0 text-[13px] font-semibold text-warn">Waiting</span>}
            {owner && <OwnerAvatar person={owner} />}
            {due?.tone === "late" && <DueLabel {...due} />}
          </button>
        </div>
      </SwipeRow>
    );
  };
  const todoRow = (t: WorkTodo) => (
    <SwipeRow key={t.id} onWhen={onWhenTodo && !t.done ? () => onWhenTodo(t) : undefined}>
      <div className={`${row} ${lit === t.id ? "bg-surface" : ""}`}>
        <span className="flex w-5 shrink-0 justify-center">
          <button
            type="button"
            aria-label={`Check off ${t.title}`}
            onClick={() => {
              actions.updateTodo(t.id, { done: true });
              onToast(`${t.title} done`, () => actions.updateTodo(t.id, { done: false }));
            }}
            className="size-[15px] rounded-xs border-[1.5px] border-overlay"
          />
        </span>
        <button type="button" onClick={(e) => onTap(e, "todo", t.id, () => onOpenTodo(t))} className="flex min-w-0 flex-1 items-center gap-[9px] self-stretch text-left">
          {t.when_on && <StepWhenTag iso={t.when_on} />}
          <span className={title}>{t.title}</span>
        </button>
      </div>
    </SwipeRow>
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
  const areaHeader = (a: WorkArea) =>
    header(
      a.id,
      <span className="flex items-center gap-1">
        <WorkCube area={a} />
        {a.emoji && <WorkAreaMark area={a} size={20} />}
      </span>,
      a.name,
      `/work?l=area&a=${a.id}`,
    );
  return { cardRow, todoRow, header, areaHeader };
}

const sortedAreas = (areas: WorkArea[]) => [...areas].sort((a, b) => a.position - b.position);

/** Today, like Things: what's in Today under each Area's name (no-Area cards first). */
export function WorkToday({ r, cards, todos }: { r: WorkRowKit; cards: WorkCard[]; todos: WorkTodo[] }) {
  const { areas } = useWorkBoard();
  const list = sortedAreas(areas);
  return (
    <div className="mt-4">
      {[null, ...list.map((a) => a.id)].map((aid) => {
        const own = (x: string | null) => (aid === null ? !list.some((a) => a.id === x) : x === aid);
        const t = todos.filter((x) => own(x.area_id));
        const cs = cards.filter((c) => own(c.area_id));
        if (!t.length && !cs.length) return null;
        const a = list.find((x) => x.id === aid);
        return (
          <div key={aid ?? "none"}>
            {a && r.areaHeader(a)}
            {t.map(r.todoRow)}
            {cs.map((c) => r.cardRow(c))}
          </div>
        );
      })}
    </div>
  );
}

/** Upcoming, like Things: each of the next seven days under its big date and name, even when
 *  empty, then each later month. Cards by their day and Area to-dos with a When day. */
export function WorkUpcoming({ r, cards, todos, dayOf }: { r: WorkRowKit; cards: WorkCard[]; todos: WorkTodo[]; dayOf: (c: WorkCard) => string | null }) {
  const today = todayISO();
  type Row = { date: string; el: React.ReactNode };
  const rows: Row[] = [
    ...cards.filter((c) => (dayOf(c) ?? "") > today).map((c) => ({ date: dayOf(c)!, el: r.cardRow(c, { date: true }) })),
    ...todos.filter((t) => !t.done && t.when_on && t.when_on > today).map((t) => ({ date: t.when_on!, el: r.todoRow(t) })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const days = Array.from({ length: 7 }, (_, n) => addDays(today, n + 1));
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

/** Anytime, like Things: each Area under its header with its open to-dos and cards, three at a
 *  time with "Show N more"; cards with no Area first. */
export function WorkAnytime({ r, cards, todos, active }: { r: WorkRowKit; cards: WorkCard[]; todos: WorkTodo[]; active: WorkCard[] }) {
  const { areas, items } = useWorkBoard();
  // Open cards with no open step, moved here from Work's old Dashboard (2026-11-16, the owner's
  // pick, like Personal's): Anytime is about what's ready to work on.
  const noStep = active.filter((c) => !stepsOf(items, c.id).some((s) => !s.done));
  const list = sortedAreas(areas);
  const [shown, setShown] = useState<string[]>([]);
  const today = todayISO();
  return (
    <div className="mt-2">
      {[null, ...list.map((a) => a.id)].map((aid) => {
        const own = (x: string | null) => (aid === null ? !list.some((a) => a.id === x) : x === aid);
        const a = list.find((x) => x.id === aid);
        const els = [
          ...(aid ? todos.filter((t) => !t.done && own(t.area_id) && !(t.when_on && t.when_on > today)).sort((x, y) => x.position - y.position).map(r.todoRow) : []),
          ...cards.filter((c) => own(c.area_id)).sort((x, y) => x.position - y.position).map((c) => r.cardRow(c)),
        ];
        if (!els.length) return null;
        const key = aid ?? "none";
        const all = shown.includes(key);
        return (
          <div key={key}>
            {a ? r.areaHeader(a) : <div className="h-4" />}
            {all ? els : els.slice(0, 3)}
            {!all && els.length > 3 && (
              <button type="button" onClick={() => setShown([...shown, key])} className="mt-1 ml-1 h-8 text-[16px] font-semibold text-muted hover:text-ink">
                Show {els.length - 3} more
              </button>
            )}
          </div>
        );
      })}
      {noStep.length > 0 && (
        <div>
          {r.header("nostep", <ListIcon list="anytime" size={22} />, "Needs a next step")}
          {(shown.includes("nostep") ? noStep : noStep.slice(0, 5)).map((c) => r.cardRow(c))}
          {!shown.includes("nostep") && noStep.length > 5 && (
            <button type="button" onClick={() => setShown([...shown, "nostep"])} className="mt-1 ml-1 h-8 text-[16px] font-semibold text-muted hover:text-ink">
              Show {noStep.length - 5} more
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Someday, like Things: plain rows with a dashed circle. */
export function WorkSomeday({ r, cards }: { r: WorkRowKit; cards: WorkCard[] }) {
  return <div className="mt-5">{cards.map((c) => r.cardRow(c, { someday: true }))}</div>;
}

function CheckGlyph() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** The Logbook, like Things: what's done, newest first, under Today, Yesterday and each month;
 *  a filled check (a circle for cards, a box for to-dos) that brings one back (Undo), the day it
 *  was done, the title and its Area. */
export function WorkLogbook({
  cards,
  todos,
  onOpenCard,
  onOpenTodo,
  onToast,
}: {
  cards: WorkCard[];
  todos: WorkTodo[];
  onOpenCard: (id: string) => void;
  onOpenTodo: (t: WorkTodo) => void;
  onToast: Toast;
}) {
  const { areas, actions } = useWorkBoard();
  const { tap, lit } = useDoubleTap();
  const today = todayISO();
  const yesterday = addDays(today, -1);
  const dayOf = (ts: string | null) => (ts ? toISO(new Date(ts)) : "");
  const areaName = (id: string | null) => areas.find((a) => a.id === id)?.name;
  const paneIs = usePaneIs();
  const rowCls = (id: string) => `flex h-11 items-center gap-[9px] rounded-sm px-1 lg:h-[35px] ${lit === id || paneIs(id) ? "bg-surface" : ""}`;
  const logDay = (day: string) => <span className="w-[52px] shrink-0 text-[13px] font-semibold text-muted tabular-nums">{day ? shortDate(day) : ""}</span>;
  type Row = { id: string; day: string; at: string; el: React.ReactNode };
  const rows: Row[] = [
    ...cards.slice(0, 200).map((c) => {
      const day = dayOf(c.completed_at);
      return {
        id: c.id,
        day,
        at: c.completed_at ?? "",
        el: (
          <div key={c.id} className={rowCls(c.id)}>
            <span className="flex w-5 shrink-0 justify-center">
              <button
                type="button"
                aria-label={`Bring back ${c.title}`}
                onClick={() => {
                  actions.moveCard(c.id, "todo");
                  onToast(`${c.title} back in Up next`, () => actions.moveCard(c.id, "done"));
                }}
                className="flex size-[18px] items-center justify-center rounded-pill bg-accent text-accent-ink"
              >
                <CheckGlyph />
              </button>
            </span>
            <button type="button" onClick={(e) => tap(e, c.id, () => onOpenCard(c.id))} className="flex min-w-0 flex-1 items-center gap-[9px] self-stretch text-left">
              {logDay(day)}
              <span className="min-w-0 truncate text-[17px] text-muted capitalize lg:text-[18px]">{c.title}</span>
              <span className="shrink-0 truncate text-[14px] text-muted opacity-75">{areaName(c.area_id)}</span>
            </button>
          </div>
        ),
      };
    }),
    ...todos.slice(0, 200).map((t) => {
      const day = dayOf(t.completed_at);
      return {
        id: t.id,
        day,
        at: t.completed_at ?? "",
        el: (
          <div key={t.id} className={rowCls(t.id)}>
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
            <button type="button" onClick={(e) => tap(e, t.id, () => onOpenTodo(t))} className="flex min-w-0 flex-1 items-center gap-[9px] self-stretch text-left">
              {logDay(day)}
              <span className="min-w-0 truncate text-[17px] text-muted lg:text-[18px]">{t.title}</span>
              <span className="shrink-0 truncate text-[14px] text-muted opacity-75">{areaName(t.area_id)}</span>
            </button>
          </div>
        ),
      };
    }),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const key =
      r.day === today
        ? "Today"
        : r.day === yesterday
          ? "Yesterday"
          : r.day
            ? fromISO(`${r.day.slice(0, 7)}-01`).toLocaleDateString("en-US", { month: "long", year: r.day.startsWith(today.slice(0, 4)) ? undefined : "numeric" })
            : "Earlier";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return (
    <div className="mt-2">
      {[...groups].map(([name, list]) => (
        <section key={name} className="mt-6">
          <h2 className="on-bg border-b border-line-soft pb-1 pl-1 text-[17px] font-semibold">{name}</h2>
          <div className="mt-1.5">{list.map((x) => x.el)}</div>
        </section>
      ))}
    </div>
  );
}

function capturedAt(ts: string) {
  const d = new Date(ts);
  const day = toISO(d);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (day === todayISO()) return time;
  return `${shortDate(day)}, ${time}`;
}

/** The pane value for a Work Inbox capture (`?c=in:<id>`), like Personal's `?pane=in:<id>`. */
export const WORK_INBOX_PANE = "in:";

/** A Work capture's details: where it came from, the link, Notes, and File to (the best guesses,
 *  Pick another…, New card in the best guess's Area, Someday, Toss), each with Undo. In place on a
 *  phone; `large` in the pane beside the Inbox on a computer (the same as Personal's `InboxCaptureBody`). */
function WorkCaptureBody({ it, onClose, onOpenCard, onToast, large }: { it: WorkInboxItem; onClose: () => void; onOpenCard: (id: string) => void; onToast: Toast; large?: boolean }) {
  const { cards, items, areas, actions } = useWorkBoard();
  const live = cards.filter(open);
  const quiet = large ? "h-10 rounded-md bg-well px-3.5 text-[14px] font-semibold" : "h-8 rounded-pill bg-well px-3 text-[13px] font-semibold";
  const site = it.link ? domainOf(it.link) : null;
  const guesses = bestGuesses({ title: it.title, note: it.note, url: it.link }, live, items, 2);
  const guessArea = areas.find((a) => a.id === guesses[0]?.area_id);

  function file(card: WorkCard) {
    const step = actions.addItem(card.id, it.title);
    const link = it.link ? actions.addLink(card.id, it.title, it.link) : undefined;
    actions.removeInbox(it.id);
    onClose();
    onToast(`Added to ${card.title}`, () => {
      if (step) actions.deleteItem(step);
      if (link) actions.deleteLink(link);
      actions.addInbox({ title: it.title }, it);
    });
  }
  function newCard(status: "todo" | "backlog", areaId: string | null) {
    const id = actions.createCard({ title: it.title, notes: it.note, status, area_id: areaId });
    const link = it.link ? actions.addLink(id, it.title, it.link) : undefined;
    actions.removeInbox(it.id);
    onClose();
    onToast(status === "todo" ? `New card: ${it.title}` : "Moved to Someday", () => {
      if (link) actions.deleteLink(link);
      actions.deleteCard(id);
      actions.addInbox({ title: it.title }, it);
    });
    if (status === "todo") onOpenCard(id);
  }
  function toss(label: string) {
    actions.removeInbox(it.id);
    onClose();
    onToast(label, () => actions.addInbox({ title: it.title }, it));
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
        <p className={`text-[13px] text-muted ${large ? "mt-2" : "mt-1"}`}>{["Tagged", capturedAt(it.created_at), site].filter(Boolean).join(" · ")}</p>
        {it.link &&
          (large ? (
            <a href={it.link} target="_blank" rel="noopener noreferrer" className="bg-surface border border-line-soft mt-3 flex items-center gap-2 rounded-lg px-3.5 py-3">
              <span className="min-w-0 flex-1 truncate">{it.link.replace(/^https?:\/\//, "")}</span>
              <span className="shrink-0 font-semibold text-accent">Open ↗</span>
            </a>
          ) : (
            <a href={it.link} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[14px] font-semibold text-accent">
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
            label="Pick another card"
            buttonClassName={`${quiet} ${large ? "w-full text-left" : ""}`}
            items={live
              .slice()
              .sort((x, y) => x.title.localeCompare(y.title))
              .map((c) => ({ label: c.title, onClick: () => file(c) }))}
          >
            Pick another…
          </PopMenu>
          <button type="button" onClick={() => newCard("todo", guessArea?.id ?? null)} className={`${quiet} ${large ? "text-left" : ""}`}>
            New card{guessArea ? ` in ${guessArea.name}` : ""}
          </button>
          <button type="button" onClick={() => newCard("backlog", null)} className={`${quiet} ${large ? "text-left" : ""}`}>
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

/** A Work Inbox capture in the pane beside the Inbox (computer), like Personal's `InboxCapturePane`. */
export function WorkCapturePane({ id, onClose, onOpenCard, onToast }: { id: string; onClose: () => void; onOpenCard: (id: string) => void; onToast: Toast }) {
  const { inbox } = useWorkBoard();
  const it = inbox.find((x) => x.id === id);
  return (
    <div className="px-8 pt-[34px] pb-24">
      {it ? <WorkCaptureBody it={it} onClose={onClose} onOpenCard={onOpenCard} onToast={onToast} large /> : <p className="pt-2 text-muted">This capture was filed or tossed.</p>}
    </div>
  );
}

/** The Work Inbox like Things (and Personal's `InboxDesk`), on a phone and a computer: the icon,
 *  title and the Group and sort / ••• More buttons, then plain rows; the box marks one done (Undo).
 *  On a computer one click opens a capture in the pane on the right; on a phone a double tap opens it in place. The + types a
 *  new capture at the top. */
export function WorkInbox({
  typing,
  onTyped,
  onOpenCard,
  onOpenPane,
  onToast,
  newLine,
}: {
  typing: boolean;
  onTyped: (text: string) => void;
  onOpenCard: (id: string) => void;
  /** Computer: open a capture in the right pane. */
  onOpenPane?: (id: string) => void;
  onToast: Toast;
  newLine: (onDone: (text: string) => void) => React.ReactNode;
}) {
  const { inbox, actions } = useWorkBoard();
  const { tap, lit, setLit } = useDoubleTap();
  const paneIs = usePaneIs();
  const [opened, setOpened] = useState<string | null>(null);
  const [activities, setActivities] = useState(false);
  const desktop = !!onOpenPane;
  useEffect(() => {
    if (!opened) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector('[role="menu"]') && setOpened(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [opened]);

  // Group and sort, like Personal's Inbox: Custom (newest at the top), by the day it came in, or
  // none; sorted by when it came in or by title.
  const lv = useListView("work.inbox");
  const sorted =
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

  function toss(it: WorkInboxItem) {
    actions.removeInbox(it.id);
    onToast(`${it.title} done`, () => actions.addInbox({ title: it.title }, it));
  }
  function openIt(id: string) {
    setLit(null);
    if (onOpenPane) onOpenPane(id);
    else setOpened(id);
  }
  function print(withContent: boolean) {
    const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
    const w = window.open("", "_blank", "width=820,height=900");
    if (!w) return onToast("Allow pop-ups to print", () => {});
    const body = sorted
      .map((r) => `<li>☐ ${esc(r.title)}${withContent ? `${r.note ? `<div class="notes">${esc(r.note)}</div>` : ""}${r.link ? `<div class="notes">${esc(r.link)}</div>` : ""}` : ""}</li>`)
      .join("");
    w.document.write(`<!doctype html><html><head><title>Work Inbox</title><style>body{font:14px/1.45 -apple-system,"Segoe UI",system-ui,sans-serif;color:#111;background:#fff;margin:32px}h1{font-size:24px}ul{list-style:none;padding:0}li{padding:4px 0}.notes{color:#555;margin-left:22px}</style></head><body><h1>Inbox</h1><ul>${body || "<li>Nothing here.</li>"}</ul></body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 150);
  }
  function share() {
    const text = ["Inbox", ...sorted.map((it) => `• ${it.title}${it.link ? ` ${it.link}` : ""}`)].join("\n");
    if (navigator.share) return void navigator.share({ title: "Inbox", text }).catch(() => {});
    navigator.clipboard?.writeText(text).then(() => onToast("Inbox copied", () => {}), () => {});
  }

  return (
    <>
      <WorkPageTitle
        title="Inbox"
        icon="inbox"
        right={
          <ListViewMenus
            list="work.inbox"
            groupChoices={["custom", "created", "none"]}
            sortChoices={["custom", "created", "title"]}
            onPrint={print}
            onShare={share}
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
        {typing && newLine(onTyped)}
        {sorted.map((it, i) => {
          const site = it.link ? domainOf(it.link) : null;
          const head = byDay && (i === 0 || dayLabel(sorted[i - 1].created_at) !== dayLabel(it.created_at)) && (
            <div className="on-bg mt-4 mb-1 border-b border-line-soft px-1 pb-1 text-[14px] font-semibold first:mt-0">{dayLabel(it.created_at)}</div>
          );
          const row =
            opened === it.id && !desktop ? (
              <div className="bg-surface border border-line-soft shadow-raised my-2 rounded-lg px-3 pt-2.5 pb-3">
                <WorkCaptureBody it={it} onClose={() => setOpened(null)} onOpenCard={onOpenCard} onToast={onToast} />
              </div>
            ) : (
              <div className={`flex h-11 items-center gap-[9px] rounded-sm px-1 lg:h-[35px] ${lit === it.id || paneIs(`${WORK_INBOX_PANE}${it.id}`) ? "bg-surface" : ""}`}>
                <span className="flex w-5 shrink-0 justify-center">
                  <button type="button" aria-label={`Done with ${it.title}`} onClick={() => toss(it)} className="size-[15px] rounded-xs border-[1.5px] border-overlay" />
                </span>
                <button type="button" onClick={(e) => tap(e, it.id, () => openIt(it.id), undefined, desktop)} className="flex min-w-0 flex-1 items-center gap-2 self-stretch text-left">
                  <span className="on-bg min-w-0 truncate text-[17px] lg:text-[18px]">{it.title}</span>
                  {(it.note || it.link) && (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" strokeWidth="2" strokeLinecap="round" aria-label="Has a note or link" className="shrink-0">
                      <path d="M6 3h9l4 4v14H6zM9 12h7M9 16h5" />
                    </svg>
                  )}
                  <span className="flex-1" />
                  <span className="shrink-0 text-[13px] text-muted">
                    {site && <span className="hidden lg:inline">{site} · </span>}
                    {capturedAt(it.created_at)}
                  </span>
                </button>
              </div>
            );
          return (
            <Fragment key={it.id}>
              {head}
              {row}
            </Fragment>
          );
        })}
      </div>
    </>
  );
}

// ---------- Group and sort and ••• More in Work ----------

/** A Work list drawn by its Group and sort choice instead of its own layout. */
export function WorkGrouped({ r, list, view: v, cards, todos }: { r: WorkRowKit; list: string; view: ListView; cards: WorkCard[]; todos: WorkTodo[] }) {
  const { areas, people } = useWorkBoard();
  const today = todayISO();
  type E = { kind: "card"; c: WorkCard } | { kind: "todo"; t: WorkTodo };
  const entries: E[] = [...cards.map((c) => ({ kind: "card" as const, c })), ...todos.map((t) => ({ kind: "todo" as const, t }))];
  const asc = (ORDER_LISTS.includes(list) ? v.order : list === "work.logbook" ? "desc" : "asc") === "asc";
  const date = (e: E) => (e.kind === "card" ? (e.c.status === "done" ? e.c.completed_at?.slice(0, 10) : (e.c.when_on && e.c.due_date ? (e.c.when_on < e.c.due_date ? e.c.when_on : e.c.due_date) : e.c.when_on ?? e.c.due_date)) : e.t.done ? e.t.completed_at?.slice(0, 10) : e.t.when_on) ?? "";
  const title = (e: E) => (e.kind === "card" ? e.c.title : e.t.title);
  const prio = (e: E) => (e.kind === "card" ? ({ high: 0, medium: 1, low: 2 } as Record<string, number>)[e.c.priority ?? ""] ?? 3 : 3);
  const key: Record<string, (e: E) => string> = {
    date,
    created: (e) => (e.kind === "card" ? e.c.created_at : e.t.created_at),
    modified: (e) => (e.kind === "card" ? e.c.updated_at : e.t.completed_at ?? e.t.created_at),
    title: (e) => title(e).toLowerCase(),
    priority: (e) => String(prio(e)),
    category: () => "",
  };
  const sorted =
    v.sort === "custom"
      ? entries
      : [...entries].sort((a, b) => {
          const x = key[v.sort](a);
          const y = key[v.sort](b);
          if (x === y) return title(a).localeCompare(title(b));
          if (!x) return 1;
          if (!y) return -1;
          return x.localeCompare(y) * (asc ? 1 : -1);
        });
  const grp = v.group === "custom" ? nativeGroup(list) : v.group;
  const groupOf = (e: E): { key: string; label: string } => {
    if (grp === "kind") return e.kind === "card" ? { key: "0", label: "Cards" } : { key: "1", label: "To-dos" };
    if (grp === "area") {
      const id = e.kind === "card" ? e.c.area_id : e.t.area_id;
      const i = sortedAreas(areas).findIndex((a) => a.id === id);
      return i < 0 ? { key: "!", label: "No Area" } : { key: String(i).padStart(4, "0"), label: sortedAreas(areas)[i].name };
    }
    if (grp === "priority") return { key: String(prio(e)), label: ["High", "Medium", "Low", "No priority"][prio(e)] };
    if (grp === "owner") {
      const p = e.kind === "card" ? people.find((x) => x.id === e.c.owner_id) : undefined;
      return p ? { key: `0${p.position ?? 0}`.padStart(5, "0") + p.id, label: p.name } : { key: "~", label: "No owner" };
    }
    if (grp === "created") {
      const d = (e.kind === "card" ? e.c.created_at : e.t.created_at).slice(0, 10);
      const n = -daysFromToday(d);
      return n <= 0 ? { key: "0", label: "Today" } : n === 1 ? { key: "1", label: "Yesterday" } : n < 7 ? { key: "2", label: "This week" } : { key: `3${9999 - Number(d.slice(0, 4))}${12 - Number(d.slice(5, 7))}`.padEnd(8, "0"), label: fromISO(`${d.slice(0, 7)}-01`).toLocaleDateString("en-US", { month: "long", year: "numeric" }) };
    }
    if (grp === "date") {
      const d = date(e);
      if (!d) return { key: "~", label: "No date" };
      const n = daysFromToday(d);
      if (n < 0) return { key: `0${d}`, label: "Late" };
      if (n === 0) return { key: "1", label: "Today" };
      if (n === 1) return { key: "2", label: "Tomorrow" };
      if (n < 7) return { key: `3${d}`, label: fromISO(d).toLocaleDateString("en-US", { weekday: "long" }) };
      return { key: `4${d.slice(0, 7)}`, label: fromISO(`${d.slice(0, 7)}-01`).toLocaleDateString("en-US", { month: "long" }) };
    }
    return { key: "all", label: "" };
  };
  const groups = new Map<string, { label: string; items: E[] }>();
  for (const e of sorted) {
    const g = groupOf(e);
    if (!groups.has(g.key)) groups.set(g.key, { label: g.label, items: [] });
    groups.get(g.key)!.items.push(e);
  }
  const ordered = [...groups.entries()].sort(([a], [b]) => (a.startsWith("~") ? 1 : b.startsWith("~") ? -1 : a.localeCompare(b)));
  void today;
  return (
    <div className="mt-2">
      {ordered.map(([k, g]) => (
        <div key={k}>
          {g.label ? r.header(k, null, g.label) : <div className="h-3" />}
          {g.items.map((e) => (e.kind === "card" ? r.cardRow(e.c, { date: grp === "date" }) : r.todoRow(e.t)))}
        </div>
      ))}
    </div>
  );
}

/** List activities in Work: the latest History of the list's cards. */
function WorkActivities({ title, cards, onClose }: { title: string; cards: WorkCard[]; onClose: () => void }) {
  const [loaded, setLoaded] = useState<{ key: string; rows: WorkActivity[] } | null>(null);
  const key = cards.slice(0, 150).map((c) => c.id).join(",");
  const rows = !key ? [] : loaded?.key === key ? loaded.rows : null;
  useEffect(() => {
    let off = false;
    if (!key) return;
    createClient()
      .from("work_card_activity")
      .select("*")
      .in("card_id", key.split(","))
      .order("updated_at", { ascending: false })
      .limit(60)
      .then(({ data }) => !off && setLoaded({ key, rows: (data ?? []) as WorkActivity[] }));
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
            <li key={a.id} className="flex items-start gap-2.5 py-2 text-[14px]">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold capitalize">{name(a.card_id)}</span>
                <span className="text-ink/80">You {workActivityLine(a)}</span>
              </span>
              <span className="shrink-0 text-[12px] font-semibold text-muted">{historyTimestamp(a.updated_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

/** Group and sort and ••• More for a Work list or Work Area, like Personal's (`ListViewMenus`). */
export function WorkViewMenus({ list, title, cards, todos, area = false, extra, onToast }: { list: string; title: string; cards: WorkCard[]; todos: WorkTodo[]; area?: boolean; extra?: MoreItem[]; onToast: Toast }) {
  const [activities, setActivities] = useState(false);
  const text = [...cards.map((c) => `• ${c.title}`), ...todos.map((t) => `☐ ${t.title}`)];
  const share = () => {
    const body = [title, ...text].join("\n");
    if (navigator.share) return void navigator.share({ title, text: body }).catch(() => {});
    navigator.clipboard?.writeText(body).then(() => onToast(`${title} copied`, () => {}), () => {});
  };
  const print = (withContent: boolean) => {
    const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
    const w = window.open("", "_blank", "width=820,height=900");
    if (!w) return onToast("Allow pop-ups to print", () => {});
    const rows = [
      ...cards.map((c) => `<li>☐ ${esc(c.title)}${c.due_date ? ` <span class="d">${esc(shortDate(c.due_date))}</span>` : ""}${withContent && c.notes ? `<div class="n">${esc(c.notes).replace(/\n/g, "<br>")}</div>` : ""}</li>`),
      ...todos.map((t) => `<li>☐ ${esc(t.title)}${withContent && t.notes ? `<div class="n">${esc(t.notes)}</div>` : ""}</li>`),
    ].join("");
    w.document.write(`<!doctype html><html><head><title>${esc(title)}</title><style>body{font:14px/1.45 -apple-system,"Segoe UI",sans-serif;color:#111;background:#fff;margin:32px}ul{list-style:none;padding:0}li{padding:4px 0}.d{color:#888;font-size:12px}.n{color:#444;margin-left:22px}</style></head><body><h1>${esc(title)}</h1><ul>${rows || "<li>Nothing here.</li>"}</ul></body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 150);
  };
  return (
    <>
      <ListViewMenus
        list={list}
        area={area}
        groupList={area ? WORK_AREA_GROUPS : WORK_GROUPS}
        sortChoices={["custom", "date", "created", "modified", "title", "priority"]}
        onPrint={print}
        onShare={share}
        onActivities={() => setActivities(true)}
        extra={extra}
        extraLabel={area ? title : undefined}
      />
      {activities && <WorkActivities title={title} cards={cards} onClose={() => setActivities(false)} />}
    </>
  );
}
