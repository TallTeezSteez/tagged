"use client";

// Weekly Review and monthly Spending (Tagged 3 brief), shown on the Projects page as
// ?l=review and ?l=spending.
//
// Weekly Review walks through what needs a look once
// a week, one card per step: the Inbox, late and due-soon projects, Upkeep in the next week
// (check off right there), active projects with no next step, Someday, and what was spent, with
// "This week" numbers, a progress ring and Looking ahead (the next 3 weeks). The shared parts
// are in components/review-parts.tsx; Work mode's own review is work/work-review.tsx.
//
// Spending: one month at a time, the total, by category, by project, every expense, and a
// CSV download (opens in Excel or Numbers).

import { P1, P2, NAME1, NAME2 } from "@/lib/people";
import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { WhoBadge } from "@/components/ios";
import { useUndoToast } from "@/components/undo-toast";
import {
  FinishButton,
  LookingAhead,
  ProgressRing,
  ReviewHeader,
  ReviewLayout,
  ReviewStep,
  RowCheck,
  StatList,
  StatStrip,
  reviewChip,
  reviewMore,
  reviewRow,
  useReviewMemory,
  type AheadRow,
  type Stat,
} from "@/components/review-parts";
import { CATEGORY_COLOR, ExpenseSheet, spentByCategory } from "@/components/card/expenses";
import { money } from "@/lib/shopping";
import { addDays, daysFromToday, shortDate, todayISO } from "@/lib/dates";
import { listBuckets } from "@/lib/lists";
import { stepsFor, useStore } from "@/lib/store";
import type { Card, Expense } from "@/lib/types";

export function WeeklyReview({ onOpenList }: { onOpenList: (l: "inbox" | "someday") => void }) {
  const { cards, items, maintenance, inbox, inboxReady, expenses, expensesReady, actions } = useStore();
  const memory = useReviewMemory("personal");
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+1.25rem)] md:bottom-6");
  const today = todayISO();
  const weekAgo = addDays(today, -7);
  const { active, someday } = listBuckets(cards, maintenance, null);
  const late = active.filter((c) => c.due_date && c.due_date < today);
  const soon = active.filter((c) => c.due_date && c.due_date >= today && daysFromToday(c.due_date) < 7);
  const stuck = active.filter((c) => !stepsFor(items, c.id).some((s) => !s.done));
  const maintSoon = maintenance
    .filter((m) => m.next_due && daysFromToday(m.next_due) < 7)
    .sort((a, b) => a.next_due.localeCompare(b.next_due));
  const maintLate = maintSoon.filter((m) => m.next_due < today);
  const finished = cards.filter((c) => c.status === "done" && c.completed_at && c.completed_at.slice(0, 10) > weekAgo);
  const spentWeek = expenses.filter((e) => e.spent_on > weekAgo && e.spent_on <= today);
  const spentTotal = Math.round(spentWeek.reduce((n, e) => n + e.amount, 0) * 100) / 100;
  const ahead = active
    .filter((c) => c.due_date && daysFromToday(c.due_date) >= 7 && daysFromToday(c.due_date) <= 21)
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!));
  const [showAllUpkeep, setShowAllUpkeep] = useState(false);

  const checkUpkeep = (id: string, title: string) => {
    const undo = actions.completeMaintenance(id);
    showToast(`${title} done`, undo);
  };
  const moveTo = (c: Card, status: Card["status"], label: string) => {
    actions.moveCard(c.id, status);
    showToast(`${c.title} moved to ${label}`, () => actions.moveCard(c.id, c.status));
  };

  // Each step: done on its own when there's nothing left in it, or when it's marked looked at.
  type Step = { id: string; auto: boolean; node: (i: number, done: boolean) => React.ReactNode };
  const steps: Step[] = [];
  if (inboxReady)
    steps.push({
      id: "inbox",
      auto: inbox.length === 0,
      node: (i, done) => (
        <ReviewStep key="inbox" index={i} icon="inbox" tone="blue" done={done} auto={inbox.length === 0} onToggle={() => memory.toggleLooked("inbox")}
          title={inbox.length ? `Clear the Inbox (${inbox.length})` : "Inbox is clear"}
          sub={inbox.length ? "File or toss what came in" : "Nothing waiting to be filed"}
        >
          {inbox.length > 0 && (
            <div className="py-2.5">
              <button type="button" onClick={() => onOpenList("inbox")} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-9 rounded-md px-4 text-[14px] font-semibold">Open Inbox</button>
            </div>
          )}
        </ReviewStep>
      ),
    });
  steps.push({
    id: "late",
    auto: late.length === 0,
    node: (i, done) => (
      <ReviewStep key="late" index={i} icon="clock" tone="red" done={done} auto={late.length === 0} onToggle={() => memory.toggleLooked("late")}
        title={late.length ? `Late projects (${late.length})` : "No late projects"}
        sub={soon.length ? `${soon.length} due this week` : late.length ? "Pick a new date or finish them" : "Everything's on schedule"}
        subTone={late.length ? "red" : undefined}
      >
        {late.length + soon.length > 0 && (
          <div>
            {[...late, ...soon].map((c) => (
              <Link key={c.id} href={`/projects/${c.id}`} className={reviewRow}>
                <span className="min-w-0 flex-1 truncate text-[15px] capitalize">{c.title}</span>
                <span className={`text-[13px] font-semibold ${c.due_date! < today ? "text-err" : "text-warn"}`}>
                  {c.due_date! < today ? `${-daysFromToday(c.due_date!)}d late` : shortDate(c.due_date!)}
                </span>
                <ChevronRight className="size-4 text-muted" />
              </Link>
            ))}
          </div>
        )}
      </ReviewStep>
    ),
  });
  const upkeepShown = showAllUpkeep ? maintSoon : maintSoon.slice(0, 3);
  steps.push({
    id: "upkeep",
    auto: maintSoon.length === 0,
    node: (i, done) => (
      <ReviewStep key="upkeep" index={i} icon="wrench" tone="amber" done={done} auto={maintSoon.length === 0} onToggle={() => memory.toggleLooked("upkeep")}
        title={maintSoon.length ? "Upkeep this week" : "No upkeep this week"}
        sub={maintSoon.length ? [maintLate.length && `${maintLate.length} late`, maintSoon.length - maintLate.length && `${maintSoon.length - maintLate.length} due`].filter(Boolean).join(" · ") : "Nothing due in the next 7 days"}
        subTone={maintLate.length ? "red" : undefined}
      >
        {maintSoon.length > 0 && (
          <div className="lg:grid lg:grid-cols-2 lg:gap-x-6">
            {upkeepShown.map((m) => (
              <div key={m.id} className={reviewRow}>
                <Link href={`/maintenance/${m.id}`} className="min-w-0 flex-1 truncate text-[15px] capitalize">{m.title}</Link>
                <span className={`text-[13px] font-semibold ${m.next_due < today ? "text-err" : "text-warn"}`}>
                  {m.next_due < today ? `${-daysFromToday(m.next_due)}d late` : m.next_due === today ? "Today" : shortDate(m.next_due)}
                </span>
                <RowCheck label={`Check off ${m.title}`} onClick={() => checkUpkeep(m.id, m.title)} />
              </div>
            ))}
            {maintSoon.length > 3 && (
              <button type="button" onClick={() => setShowAllUpkeep((v) => !v)} className={`${reviewMore} lg:col-span-2`}>
                {showAllUpkeep ? "Show fewer" : `Show ${maintSoon.length - 3} more`}
              </button>
            )}
          </div>
        )}
      </ReviewStep>
    ),
  });
  steps.push({
    id: "next",
    auto: stuck.length === 0,
    node: (i, done) => (
      <ReviewStep key="next" index={i} icon="arrow" tone="purple" done={done} auto={stuck.length === 0} onToggle={() => memory.toggleLooked("next")}
        title={stuck.length ? "Give these a next step" : "Every project has a next step"}
        sub={stuck.length ? `${stuck.length} active project${stuck.length === 1 ? " has" : "s have"} no open steps` : undefined}
      >
        {stuck.length > 0 && (
          <div>
            {stuck.map((c) => (
              <div key={c.id} className={`${reviewRow} min-h-12`}>
                <Link href={`/projects/${c.id}`} className="min-w-0 flex-1 truncate text-[15px] capitalize">{c.title}</Link>
                <Link href={`/projects/${c.id}`} className={`${reviewChip} flex items-center`}>+ Step</Link>
                <button type="button" onClick={() => moveTo(c, "someday", "Someday")} className={reviewChip}>Someday</button>
              </div>
            ))}
          </div>
        )}
      </ReviewStep>
    ),
  });
  steps.push({
    id: "someday",
    auto: someday.length === 0,
    node: (i, done) => (
      <ReviewStep key="someday" index={i} icon="box" tone="tan" done={done} auto={someday.length === 0} onToggle={() => memory.toggleLooked("someday")}
        title="Anything ready to start?"
        sub={someday.length ? `${someday.length} project${someday.length === 1 ? "" : "s"} in Someday` : "Someday is empty"}
      >
        {someday.length > 0 && (
          <div>
            {someday.slice(0, 3).map((c) => (
              <div key={c.id} className={`${reviewRow} min-h-12`}>
                <Link href={`/projects/${c.id}`} className="min-w-0 flex-1 truncate text-[15px] capitalize">{c.title}</Link>
                <button type="button" onClick={() => moveTo(c, "todo", "Up Next")} className={reviewChip}>→ Up Next</button>
              </div>
            ))}
            {someday.length > 3 && (
              <button type="button" onClick={() => onOpenList("someday")} className={reviewMore}>See all {someday.length}</button>
            )}
          </div>
        )}
      </ReviewStep>
    ),
  });
  if (expensesReady) {
    const cats = spentByCategory(spentWeek);
    steps.push({
      id: "spending",
      auto: spentWeek.length === 0,
      node: (i, done) => (
        <ReviewStep key="spending" index={i} icon="money" tone="green" done={done} auto={spentWeek.length === 0} onToggle={() => memory.toggleLooked("spending")}
          title="Spending this week"
          sub={spentWeek.length ? `${money(spentTotal)} · ${spentWeek.length} expense${spentWeek.length === 1 ? "" : "s"}` : "Nothing spent this week"}
        >
          {spentWeek.length > 0 && (
            <div className="flex flex-col gap-2.5 py-3">
              <div className="flex h-2 gap-0.5 overflow-hidden rounded-pill">
                {cats.map(([cat, amt]) => (
                  <span key={cat} style={{ flex: amt, background: CATEGORY_COLOR[cat] ?? CATEGORY_COLOR.Other }} />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] text-muted">
                {cats.map(([cat, amt]) => (
                  <span key={cat}>{cat} {money(amt)}</span>
                ))}
              </div>
              <Link href="/finance" className="text-[15px] font-semibold text-accent">Open Finance</Link>
            </div>
          )}
        </ReviewStep>
      ),
    });
  }

  const doneOf = (s: Step) => s.auto || memory.looked.includes(s.id);
  const doneCount = steps.filter(doneOf).length;
  const stats: Stat[] = [
    { label: "Finished", value: String(finished.length), tone: "green" },
    { label: "Late", value: String(late.length + maintLate.length), tone: late.length + maintLate.length ? "red" : undefined },
    { label: "Due soon", value: String(soon.length + maintSoon.length - maintLate.length), tone: "amber" },
    ...(expensesReady ? [{ label: "Spent", value: money(Math.round(spentTotal)).replace(/\.00$/, "") }] : []),
  ];
  const aheadRows: AheadRow[] = ahead.map((c) => ({
    id: c.id,
    date: c.due_date!,
    title: c.title,
    href: `/projects/${c.id}`,
    badge: <WhoBadge assignee={c.assignee} size={22} />,
  }));
  const finish = () => {
    memory.finish();
    showToast("Weekly Review finished", () => {});
  };

  return (
    <div className="">
      <ReviewHeader
        week={memory.week}
        last={memory.last}
        done={doneCount}
        total={steps.length}
        onFinish={finish}
        finishedToday={memory.last === today}
      />
      <div className="mt-3.5">
        <StatStrip stats={stats} />
      </div>
      <ReviewLayout
        steps={
          <>
            {steps.map((s, i) => s.node(i + 1, doneOf(s)))}
            <div className="lg:hidden">
              <LookingAhead rows={aheadRows} phone />
            </div>
            <FinishButton left={steps.length - doneCount} onFinish={finish} finishedToday={memory.last === today} />
          </>
        }
        side={
          <>
            <div className="bg-surface/30 border border-line-soft rounded-lg flex items-center gap-4 p-4">
              <ProgressRing done={doneCount} total={steps.length} size={76} />
              <div>
                <div className="text-[16px] font-semibold">
                  {steps.length - doneCount ? `${steps.length - doneCount} step${steps.length - doneCount === 1 ? "" : "s"} left` : "Every step is done"}
                </div>
                <div className="text-[13px] text-muted">Tap a step&apos;s number once you&apos;ve looked at it.</div>
              </div>
            </div>
            <StatList stats={stats} />
            <LookingAhead rows={aheadRows} phone={false} />
          </>
        }
      />
      {toast}
    </div>
  );
}

// ---------- Spending ----------

const monthLabel = (ym: string) =>
  new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
const shiftMonth = (ym: string, by: number) => {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

function csvCell(v: string | number) {
  const s = String(v);
  // Quote everything, and keep spreadsheet apps from treating text as a formula.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function Spending() {
  const { expenses, cards } = useStore();
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const list = expenses
    .filter((e) => e.spent_on.startsWith(month))
    .sort((a, b) => b.spent_on.localeCompare(a.spent_on));
  const total = Math.round(list.reduce((n, e) => n + e.amount, 0) * 100) / 100;
  const cats = spentByCategory(list);
  const title = (id: string | null) => cards.find((c) => c.id === id)?.title ?? "No project";
  const byProject = new Map<string, number>();
  for (const e of list) byProject.set(e.card_id ?? "", Math.round(((byProject.get(e.card_id ?? "") ?? 0) + e.amount) * 100) / 100);

  function download() {
    const rows = [
      ["Date", "Store", "Amount", "Category", "Project", "Paid by", "Note"],
      ...list.map((e) => [
        e.spent_on,
        e.store,
        e.amount.toFixed(2),
        e.category,
        e.card_id ? title(e.card_id) : "",
        e.paid_by === P1 ? NAME1 : e.paid_by === P2 ? NAME2 : "",
        e.note,
      ]),
    ];
    const csv = rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `Tagged spending ${month}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="mt-4">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))} className="bg-surface flex size-10 items-center justify-center rounded-pill text-accent">
          <ChevronLeft className="size-5" />
        </button>
        <span className="flex-1 text-center text-[17px] font-semibold">{monthLabel(month)}</span>
        <button type="button" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))} className="bg-surface flex size-10 items-center justify-center rounded-pill text-accent">
          <ChevronRight className="size-5" />
        </button>
      </div>

      <div className="bg-surface/30 border border-line-soft rounded-lg mt-3 px-4 py-3">
        <div className="text-[30px] font-semibold tabular-nums">{money(total)}</div>
        {total > 0 && (
          <>
            <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-pill bg-line" aria-hidden>
              {cats.map(([c, n]) => (
                <span key={c} style={{ width: `${(n / total) * 100}%`, background: CATEGORY_COLOR[c] ?? CATEGORY_COLOR.Other }} />
              ))}
            </div>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
              {cats.map(([c, n]) => (
                <li key={c} className="flex items-center gap-1.5">
                  <span className="size-2 rounded-pill" style={{ background: CATEGORY_COLOR[c] ?? CATEGORY_COLOR.Other }} />
                  {c} {money(n)}
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => setAdding(true)} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-10 rounded-md px-4 text-[14px] font-semibold">
            Add expense
          </button>
          <button type="button" onClick={download} disabled={!list.length} className="bg-surface min-h-10 rounded-pill px-4 text-[14px] font-semibold disabled:opacity-50">
            Download CSV
          </button>
        </div>
      </div>

      {byProject.size > 0 && (
        <>
          <h2 className="on-bg-muted mt-5 mb-2 px-1.5 text-[13px] font-semibold tracking-wide text-muted uppercase">By project</h2>
          <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
            {[...byProject.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([id, n]) => {
                const row = (
                  <>
                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold capitalize">{id ? title(id) : "No project"}</span>
                    <span className="text-[15px] font-semibold tabular-nums">{money(n)}</span>
                  </>
                );
                const cls = `flex min-h-11 items-center gap-3 px-4`;
                return id ? (
                  <Link key={id} href={`/projects/${id}`} className={cls}>{row}</Link>
                ) : (
                  <div key="none" className={cls}>{row}</div>
                );
              })}
          </div>
        </>
      )}

      <h2 className="on-bg-muted mt-5 mb-2 px-1.5 text-[13px] font-semibold tracking-wide text-muted uppercase">Every expense</h2>
      {list.length ? (
        <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
          {list.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => setEditing(e)}
              className={`flex min-h-12 w-full items-center gap-3 px-4 text-left`}
            >
              <span className="size-2 shrink-0 rounded-pill" style={{ background: CATEGORY_COLOR[e.category] ?? CATEGORY_COLOR.Other }} />
              <span className="min-w-0 flex-1 py-2">
                <span className="block truncate text-[15px] font-semibold">{e.store || e.category}</span>
                <span className="block truncate text-[12px] text-muted capitalize">
                  {shortDate(e.spent_on)} · {e.card_id ? title(e.card_id) : "No project"}
                </span>
              </span>
              <span className="text-[15px] font-semibold tabular-nums">{money(e.amount)}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="bg-surface/30 border border-line-soft rounded-lg p-4 text-center text-[15px] text-muted">Nothing spent in {monthLabel(month)}.</p>
      )}

      {(adding || editing) && (
        <ExpenseSheet
          card={editing ? cards.find((c) => c.id === editing.card_id) ?? null : null}
          expense={editing}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
