"use client";

// Shared parts of the focus pages: the page frame and the
// task picker used by the Pomodoro's "Working on" and Add focus record.
import { useMemo, useRef, useState } from "react";
import { Glyph } from "@/components/app-rail";
import { BackPill } from "@/components/ios";
import { useFocus, type FocusTask } from "@/lib/focus";
import { useStore } from "@/lib/store";
import { cardDay } from "@/lib/lists";
import { addDays, todayISO } from "@/lib/dates";
import { P1, P2, OWNER_ID } from "@/lib/people";

/** A focus page: the round ‹ on a phone, the icon and title, buttons on the right. */
export function FocusPage({
  icon,
  tone,
  title,
  right,
  children,
  wide = true,
  bare = false,
}: {
  icon: string;
  tone: string;
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  wide?: boolean;
  /** No padding: the page lays itself out (split panes). */
  bare?: boolean;
}) {
  const { ready, loading } = useFocus();
  const head = (
    <>
      <div className="flex h-11 items-center lg:hidden">
        <BackPill href="/menu" label="Menu" />
      </div>
      <div className="flex flex-wrap items-center gap-2.5 px-1">
        <span className={tone}>
          <Glyph name={icon} className="size-7" />
        </span>
        <h1 className="min-w-0 flex-1 text-[28px] leading-9 font-semibold">{title}</h1>
        {right}
      </div>
    </>
  );
  const body = loading ? (
    <p className="mt-8 text-center text-muted">Loading…</p>
  ) : !ready ? (
    <p className="mt-4 rounded-lg border border-line-soft p-5 text-center text-muted">This page needs a database update that isn&apos;t applied yet.</p>
  ) : (
    children
  );
  if (bare)
    return (
      <div className="min-h-[calc(100dvh-env(safe-area-inset-top))] w-full">
        {ready ? children : <div className="px-4 pt-3 md:px-6 md:pt-8 lg:pl-[102px]">{head}{body}</div>}
      </div>
    );
  return (
    <div className="min-h-[calc(100dvh-env(safe-area-inset-top))] w-full">
      <main className={`mx-auto w-full px-4 pt-3 pb-28 md:px-6 md:pt-8 lg:pr-12 lg:pl-[102px] ${wide ? "max-w-[1320px]" : "max-w-[760px]"}`}>
        {head}
        {body}
      </main>
    </div>
  );
}

/** The page's title row on its own (for split-pane pages that draw their own columns). */
export function FocusTitle({ icon, tone, title, right }: { icon: string; tone: string; title: string; right?: React.ReactNode }) {
  return (
    <>
      <div className="flex h-11 items-center lg:hidden">
        <BackPill href="/menu" label="Menu" />
      </div>
      <div className="flex flex-wrap items-center gap-2.5 px-1">
        <span className={tone}>
          <Glyph name={icon} className="size-7" />
        </span>
        <h1 className="min-w-0 flex-1 text-[28px] leading-9 font-semibold">{title}</h1>
        {right}
      </div>
    </>
  );
}

type Choice = FocusTask & { key: string };
type Group = { key: string; label: string; icon?: React.ReactNode };

/** Pick what a focus session is for: Today, Tomorrow, Next 7 days, Assigned to me, Inbox, each
 *  Area, or a day from the calendar button; a search box finds anything. */
export function TaskPicker({ value, onPick, compact = false, inline = false }: { value: FocusTask; onPick: (t: FocusTask) => void; compact?: boolean; /** The list opens in the flow (inside a dialog, so nothing clips it). */ inline?: boolean }) {
  const { cards, todos, items, inbox, folders, mine } = useStore();
  const { habits } = useFocus();
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState("today");
  const [day, setDay] = useState<string | null>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const today = todayISO();
  const me = mine.user_id === OWNER_ID ? P1 : P2;
  const live = useMemo(() => cards.filter((c) => !c.archived_at && c.status !== "done"), [cards]);
  const folderName = (id: string | null) => folders.find((f) => f.id === id)?.name ?? "";
  const card = (c: (typeof cards)[number]): Choice => ({ key: `c${c.id}`, kind: "card", id: c.id, title: c.title, sub: folderName(c.folder_id) });
  const todo = (t: (typeof todos)[number]): Choice => ({ key: `t${t.id}`, kind: "todo", id: t.id, title: t.title, sub: folderName(t.folder_id) });
  const step = (s: (typeof items)[number]): Choice => ({ key: `s${s.id}`, kind: "item", id: s.id, title: s.title, sub: cards.find((c) => c.id === s.card_id)?.title });
  const openTodos = todos.filter((t) => !t.done);
  const openSteps = items.filter((s) => !s.done && !s.is_heading && live.some((c) => c.id === s.card_id));
  const onDay = (d: string, through = d) => [
    ...live.filter((c) => {
      const x = cardDay(c, today);
      return !!x && (d === today ? x <= today : x >= d && x <= through);
    }).map(card),
    ...openTodos.filter((t) => t.when_on && (d === today ? t.when_on <= today : t.when_on >= d && t.when_on <= through)).map(todo),
    ...openSteps.filter((s) => s.when_on && (d === today ? s.when_on <= today : s.when_on >= d && s.when_on <= through)).map(step),
  ];
  const groups: Group[] = [
    { key: "today", label: "Today" },
    { key: "tomorrow", label: "Tomorrow" },
    { key: "week", label: "Next 7 days" },
    { key: "mine", label: "Assigned to me" },
    { key: "inbox", label: "Inbox" },
    ...(habits.some((h) => !h.archived_at) ? [{ key: "habits", label: "Habits" }] : []),
    ...folders.map((f) => ({ key: `f${f.id}`, label: `${f.emoji ? `${f.emoji} ` : ""}${f.name}` })),
  ];
  const list: Choice[] = (() => {
    if (q.trim()) {
      const n = q.trim().toLowerCase();
      return [...live.map(card), ...openTodos.map(todo), ...openSteps.map(step)].filter((x) => x.title.toLowerCase().includes(n)).slice(0, 40);
    }
    if (day) return onDay(day);
    if (group === "today") return onDay(today);
    if (group === "tomorrow") return onDay(addDays(today, 1));
    if (group === "week") return onDay(addDays(today, 1), addDays(today, 7));
    if (group === "mine") return live.filter((c) => c.assignee === me || c.assignee === "both").map(card);
    if (group === "inbox") return inbox.map((i) => ({ key: `i${i.id}`, kind: "none" as const, id: null, title: i.title, sub: "Inbox" }));
    if (group === "habits") return habits.filter((h) => !h.archived_at).map((h) => ({ key: `h${h.id}`, kind: "habit" as const, id: h.id, title: h.name, sub: "Habit" }));
    const fid = group.slice(1);
    return [...live.filter((c) => c.folder_id === fid).map(card), ...openTodos.filter((t) => t.folder_id === fid).map(todo)];
  })();
  const pick = (t: FocusTask) => {
    onPick(t);
    setOpen(false);
    setQ("");
  };

  return (
    <div className="relative">
      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className={`flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border border-line-soft bg-well px-3 text-left ${compact ? "" : "max-w-[460px]"}`}
        >
          <span className="size-3.5 shrink-0 rounded-xs border-[1.5px] border-overlay" aria-hidden />
          <span className={`min-w-0 truncate ${value.title ? "" : "text-muted"}`}>{value.title || "Pick a task (optional)"}</span>
          {value.sub && <span className="min-w-0 truncate text-[13px] text-overlay">· {value.sub}</span>}
          <span className="ml-auto text-muted">▾</span>
        </button>
        {/* The calendar button opens the date box's own picker (a plain label didn't open it). */}
        <span className="relative shrink-0">
        <button
          type="button"
          title="Pick by date"
          aria-label="Pick by date"
          onClick={() => {
            const el = dateRef.current;
            if (!el) return;
            try {
              el.showPicker();
            } catch {
              el.focus();
              el.click();
            }
          }}
          className="flex size-9 items-center justify-center rounded-md border border-line-soft bg-well text-muted hover:text-ink"
        >
          <Glyph name="calendar" className="size-4" />
        </button>
          <input
            ref={dateRef}
            type="date"
            tabIndex={-1}
            className="bare pointer-events-none absolute right-0 bottom-0 size-px opacity-0"
            aria-hidden
            onChange={(e) => {
              if (!e.target.value) return;
              setDay(e.target.value);
              setOpen(true);
            }}
          />
        </span>
      </div>
      {open && (
        <div className={`${inline ? "mt-1.5 max-h-[280px]" : "absolute top-11 right-0 left-0 z-30 max-h-[380px] shadow-pop"} overflow-y-auto rounded-lg border border-line bg-panel p-1.5`}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks" aria-label="Search tasks" autoFocus className="mb-1.5 h-8 w-full" />
          {!q && (
            <div className="mb-1.5 flex flex-wrap gap-1">
              {day && (
                <button type="button" onClick={() => setDay(null)} className="h-7 rounded-pill bg-accent px-2.5 text-[12.5px] font-semibold text-accent-ink">
                  {day} ✕
                </button>
              )}
              {groups.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => {
                    setGroup(g.key);
                    setDay(null);
                  }}
                  className={`h-7 rounded-pill px-2.5 text-[12.5px] font-semibold ${!day && group === g.key ? "bg-accent-soft text-accent" : "bg-well text-muted hover:text-ink"}`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          )}
          {value.kind !== "none" || value.title ? (
            <button type="button" onClick={() => pick({ kind: "none", id: null, title: "" })} className="flex h-8 w-full items-center rounded-sm px-2 text-left text-muted hover:bg-surface">
              No task
            </button>
          ) : null}
          {list.length === 0 && <p className="px-2 py-3 text-[13px] text-muted">Nothing here.</p>}
          {list.map((x) => (
            <button key={x.key} type="button" onClick={() => pick(x)} className="flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left hover:bg-surface">
              <span className="min-w-0 truncate">{x.title}</span>
              {x.sub && <span className="ml-auto min-w-0 shrink truncate text-[12px] text-overlay">{x.sub}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
