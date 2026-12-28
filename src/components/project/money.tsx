"use client";

// Money on a project.
// The budget card on the project page, the desk BUDGET and EXPENSES cards, the Expenses page
// (?v=expenses), the full-screen Add expense (?v=add, ?v=add&e=<id> to edit) and Scan receipt
// (?v=scan). Scan receipt reads the photo on the phone (tesseract.js, src/lib/receipt-read.ts)
// and fills Store, Total and Date for checking. Editing an expense can add or replace its receipt.
import { P1, P2, NAME1, NAME2, INITIAL1, INITIAL2 } from "@/lib/people";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { DateSheet } from "@/components/date-sheet";
import { Sheet } from "@/components/sheet";
import { GroupLabel } from "@/components/ios";
import { CATEGORY_COLOR } from "@/components/card/expenses";
import { money, parsePrice } from "@/lib/shopping";
import { expensesFor, useStore } from "@/lib/store";
import { addDays, fromISO, shortDate, todayISO } from "@/lib/dates";
import { EXPENSE_CATEGORIES, type Card, type Expense } from "@/lib/types";
import { readReceipt } from "@/lib/receipt-read";
import { PopMenu } from "./pop-menu";

const catColor = (c: string) => CATEGORY_COLOR[c] ?? CATEGORY_COLOR.Other;
const exact = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function useProjectMoney(card: Card) {
  const { expenses } = useStore();
  const list = expensesFor(expenses, card.id).sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at));
  const spent = Math.round(list.reduce((n, e) => n + e.amount, 0) * 100) / 100;
  const byCat = EXPENSE_CATEGORIES.map((c) => [c, Math.round(list.filter((e) => (EXPENSE_CATEGORIES.includes(e.category as never) ? e.category : "Other") === c).reduce((n, e) => n + e.amount, 0) * 100) / 100] as const);
  const budget = card.budget ?? null;
  return { list, spent, byCat, budget, left: budget !== null ? Math.round((budget - spent) * 100) / 100 : null };
}

function CategoryBar({ byCat, scale, height }: { byCat: readonly (readonly [string, number])[]; scale: number; height: number }) {
  return (
    <div className="flex gap-0.5 overflow-hidden bg-line" style={{ height, borderRadius: height / 2 }} aria-hidden>
      {byCat
        .filter(([, n]) => n > 0)
        .map(([c, n]) => (
          <span key={c} style={{ width: `${(n / (scale || 1)) * 100}%`, background: catColor(c) }} />
        ))}
    </div>
  );
}

/** The phone project page's budget card: "$642 of $1,800 budget · 5 expenses ›". */
export function BudgetCard({ card }: { card: Card }) {
  const { list, spent, budget } = useProjectMoney(card);
  const [editing, setEditing] = useState(false);
  const href = `/projects/${card.id}?v=expenses`;
  if (budget === null && !list.length)
    return (
      <>
        <button type="button" onClick={() => setEditing(true)} className="bg-surface/30 border border-line-soft rounded-lg mt-2.5 flex w-full items-center px-3.5 py-3 text-left">
          <span className="flex-1 text-[16px] font-semibold">Add a budget</span>
          <Link href={href} onClick={(e) => e.stopPropagation()} className="text-[14px] font-semibold text-accent">
            Expenses ›
          </Link>
        </button>
        {editing && <BudgetSheet card={card} onClose={() => setEditing(false)} />}
      </>
    );
  const over = budget !== null && spent > budget;
  return (
    <Link href={href} className="bg-surface/30 border border-line-soft rounded-lg mt-2.5 block px-3.5 py-3">
      <div className="flex items-baseline gap-1.5">
        <span className="text-[17px] font-semibold tabular-nums">{money(Math.round(spent))}</span>
        <span className="flex-1 text-[14px] text-muted">{budget !== null ? `of ${money(budget)} budget` : "spent"}</span>
        <span className="text-[14px] font-semibold text-accent">
          {list.length} {list.length === 1 ? "expense" : "expenses"} ›
        </span>
      </div>
      {budget !== null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-pill bg-line">
          <div className={`h-full rounded-pill ${over ? "bg-err" : "bg-accent"}`} style={{ width: `${Math.min(100, (spent / (budget || 1)) * 100)}%` }} />
        </div>
      )}
    </Link>
  );
}

/** The desk right column's BUDGET and EXPENSES cards. */
export function DeskMoney({ card }: { card: Card }) {
  const { list, spent, byCat, budget, left } = useProjectMoney(card);
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const label = "text-[12px] font-semibold tracking-[0.6px] text-muted uppercase";
  return (
    <>
      <section className="bg-surface/30 border border-line-soft rounded-lg px-4 py-3.5" aria-label="Budget">
        <div className="flex items-center">
          <span className={`${label} flex-1`}>Budget</span>
          <button type="button" onClick={() => setEditing(true)} className="text-[13px] font-semibold text-accent">
            {budget === null ? "Add" : "Edit"}
          </button>
        </div>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className="text-[26px] font-semibold tabular-nums">{exact(spent)}</span>
          {budget !== null && <span className="text-[14px] text-muted">of {money(budget)}</span>}
        </div>
        {(budget !== null || spent > 0) && (
          <div className="mt-2">
            <CategoryBar byCat={byCat} scale={Math.max(budget ?? 0, spent)} height={8} />
          </div>
        )}
        <div className="mt-2 flex flex-wrap justify-between gap-x-3 text-[13px] text-muted">
          <span>
            {byCat
              .filter(([, n]) => n > 0)
              .map(([c, n]) => `${c} ${money(Math.round(n))}`)
              .join(" · ") || "Nothing spent yet"}
          </span>
          {left !== null && (
            <span className={`font-semibold ${left < 0 ? "text-err" : "text-ok"}`}>
              {left < 0 ? `${money(Math.round(-left))} over` : `${money(Math.round(left))} left`}
            </span>
          )}
        </div>
      </section>

      <section className="bg-surface/30 border border-line-soft rounded-lg mt-3.5 overflow-hidden" aria-label="Expenses">
        <div className="flex items-center gap-2 px-4 pt-3 pb-1.5">
          <Link href={`/projects/${card.id}?v=expenses`} className={`${label} flex-1`}>
            Expenses
          </Link>
          <Link
            href={`/projects/${card.id}?v=scan`}
            aria-label="Scan receipt"
            className="flex size-8 items-center justify-center rounded-pill bg-well text-accent"
          >
            <CameraGlyph size={16} />
          </Link>
          <Link href={`/projects/${card.id}?v=add`} className="bg-accent hover:bg-accent-hover text-accent-ink flex h-8 items-center rounded-md px-3.5 text-[13px] font-semibold">
            Add
          </Link>
        </div>
        <div className="divide-y divide-line-soft">
          {list.slice(0, 6).map((e) => (
            <button key={e.id} type="button" onClick={() => router.push(`/projects/${card.id}?v=add&e=${e.id}`)} className="flex min-h-11 w-full items-center gap-2.5 px-4 text-left">
              <span className="size-2 shrink-0 rounded-pill" style={{ background: catColor(e.category) }} />
              <span className="min-w-0 flex-1 py-1.5">
                <span className="block truncate text-[14px] font-semibold">{e.store || e.category}</span>
                <span className="block truncate text-[12px] text-muted">
                  {shortDate(e.spent_on)}
                  {e.paid_by ? ` · ${e.paid_by === P1 ? NAME1 : NAME2}` : ""}
                </span>
              </span>
              <span className="text-[14px] font-semibold tabular-nums">{exact(e.amount)}</span>
            </button>
          ))}
          {!list.length && <p className="px-4 pb-3 text-[13px] text-muted">No expenses yet.</p>}
          {list.length > 6 && (
            <Link href={`/projects/${card.id}?v=expenses`} className="block px-4 py-2.5 text-[13px] font-semibold text-accent">
              All {list.length} expenses ›
            </Link>
          )}
        </div>
      </section>
      {editing && <BudgetSheet card={card} onClose={() => setEditing(false)} />}
    </>
  );
}

export function BudgetSheet({ card, onClose }: { card: Card; onClose: () => void }) {
  const { actions } = useStore();
  const [text, setText] = useState(card.budget != null ? String(card.budget) : "");
  const [error, setError] = useState("");
  return (
    <Sheet open onClose={onClose} title="Budget">
      <form
        className="pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          const n = parsePrice(text);
          if (n === "bad") return setError("Type the budget as a number, like 1800.");
          actions.updateCard(card.id, { budget: n });
          onClose();
        }}
      >
        <h2 className="text-center text-[17px] font-semibold">Budget</h2>
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="$ Budget for this project"
          aria-label="Budget in dollars"
          inputMode="decimal"
          className="mt-3 w-full rounded-lg bg-well px-4 py-3 text-[18px] font-semibold outline-none"
        />
        <p className="mt-2 text-[13px] text-muted">Leave it empty for no budget.</p>
        {error && <p role="alert" className="mt-1 text-[13px] font-semibold text-err">{error}</p>}
        <button type="submit" className="bg-accent hover:bg-accent-hover text-accent-ink mt-4 min-h-[50px] w-full rounded-md text-[17px] font-semibold">
          Save
        </button>
      </form>
    </Sheet>
  );
}

/** Signed links for receipt photos (the bucket is private). */
function useReceipts(list: Expense[]) {
  const { actions } = useStore();
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = list
    .map((e) => e.receipt_path)
    .filter(Boolean)
    .join(",");
  useEffect(() => {
    if (!key) return;
    let live = true;
    actions.photoUrls(key.split(",")).then((u) => live && setUrls(u));
    return () => {
      live = false;
    };
  }, [key, actions]);
  return urls;
}

/** The Expenses page (?v=expenses). */
export function ExpensesView({ card }: { card: Card }) {
  const { list, spent, byCat, budget, left } = useProjectMoney(card);
  const receipts = useReceipts(list);
  const router = useRouter();
  const months = new Map<string, Expense[]>();
  for (const e of list) months.set(e.spent_on.slice(0, 7), [...(months.get(e.spent_on.slice(0, 7)) ?? []), e]);
  const [budgetOpen, setBudgetOpen] = useState(false);

  return (
    <>
      <div className="px-1 text-[13px] font-semibold text-muted uppercase">{card.title}</div>
      <h1 className="px-1 text-[32px] leading-10 font-semibold">Expenses</h1>
      <section className="mt-3 rounded-lg bg-surface px-4 py-3.5">
        <div className="flex items-baseline gap-1.5">
          <span className="text-[32px] font-semibold tabular-nums">{exact(spent)}</span>
          <span className="flex-1 text-[15px] text-muted">{budget !== null ? `of ${money(budget)}` : "spent"}</span>
          <button type="button" onClick={() => setBudgetOpen(true)} className="text-[14px] font-semibold text-accent">
            {budget === null ? "Add budget" : "Edit"}
          </button>
        </div>
        {left !== null && (
          <div className={`mt-0.5 text-[14px] font-semibold ${left < 0 ? "text-err" : "text-ok"}`}>
            {left < 0 ? `${exact(-left)} over` : `${exact(left)} left`} · {Math.round((spent / (budget || 1)) * 100)}% used
          </div>
        )}
        <div className="mt-3">
          <CategoryBar byCat={byCat} scale={Math.max(budget ?? 0, spent)} height={10} />
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {byCat.map(([c, n]) => (
            <div key={c} className="min-w-0">
              <div className="flex items-center gap-1 text-[12px] text-muted">
                <span className="size-2 shrink-0 rounded-pill" style={{ background: catColor(c) }} />
                <span className="truncate">{c}</span>
              </div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums">{money(Math.round(n))}</div>
            </div>
          ))}
        </div>
      </section>
      <div className="mt-3 flex gap-2.5">
        <Link href={`/projects/${card.id}?v=add&from=expenses`} className="bg-accent hover:bg-accent-hover text-accent-ink flex h-[46px] flex-1 items-center justify-center rounded-md text-[15px] font-semibold">
          Add expense
        </Link>
        <Link href={`/projects/${card.id}?v=scan&from=expenses`} className="flex h-[46px] flex-1 items-center justify-center gap-1.5 rounded-pill bg-surface text-[15px] font-semibold text-accent">
          <CameraGlyph size={18} /> Scan receipt
        </Link>
      </div>
      {[...months].map(([m, items]) => (
        <div key={m}>
          <GroupLabel
            label={fromISO(`${m}-01`).toLocaleDateString("en-US", { month: "long", year: m.startsWith(todayISO().slice(0, 4)) ? undefined : "numeric" })}
            right={<span className="text-[13px] font-semibold text-muted tabular-nums">{exact(items.reduce((n, e) => n + e.amount, 0))}</span>}
          />
          <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
            {items.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => router.push(`/projects/${card.id}?v=add&e=${e.id}&from=expenses`)}
                className="flex min-h-14 w-full items-center gap-3 px-3.5 text-left"
              >
                {e.receipt_path ? (
                  <span className="h-[38px] w-[30px] shrink-0 overflow-hidden rounded-xs bg-paper shadow-card">
                    {receipts[e.receipt_path] && (
                      // eslint-disable-next-line @next/next/no-img-element -- private, signed URLs
                      <img loading="lazy" decoding="async" src={receipts[e.receipt_path]} alt="" className="size-full object-cover" />
                    )}
                  </span>
                ) : (
                  <span className="h-[38px] w-[30px] shrink-0 rounded-sm border-[1.5px] border-dashed border-overlay" aria-hidden />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-semibold">{e.store || e.category}</span>
                  <span className="flex items-center gap-1.5 truncate text-[13px] text-muted">
                    <span className="size-2 shrink-0 rounded-pill" style={{ background: catColor(e.category) }} />
                    {e.category}
                    {e.paid_by ? ` · ${e.paid_by === P1 ? NAME1 : NAME2}` : ""}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-[16px] font-semibold tabular-nums">{exact(e.amount)}</span>
                  <span className="block text-[12px] text-muted">{shortDate(e.spent_on)}</span>
                </span>
              </button>
            ))}
          </section>
        </div>
      ))}
      {!list.length && <p className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-5 text-center text-[15px] text-muted">No expenses yet.</p>}
      {budgetOpen && <BudgetSheet card={card} onClose={() => setBudgetOpen(false)} />}
    </>
  );
}

export function CameraGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
      <path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

const sectionLabel = "px-1 pb-2 text-[13px] font-semibold tracking-[0.6px] text-muted uppercase";

/** Full-screen New expense / Edit expense (?v=add, ?v=add&e=<id>). */
export function AddExpenseView({
  card,
  expenseId,
  onDone,
  startNote = "",
}: {
  card: Card;
  expenseId: string | null;
  onDone: () => void;
  /** A new expense's note to start with (the step page passes the step's name). */
  startNote?: string;
}) {
  const { cards, expenses, actions } = useStore();
  const expense = expenses.find((e) => e.id === expenseId) ?? null;
  const [projectId, setProjectId] = useState<string | null>(expense ? expense.card_id : card.id);
  const [amount, setAmount] = useState(expense ? expense.amount.toFixed(2) : "");
  const [store, setStore] = useState(expense?.store ?? "");
  const [typingStore, setTypingStore] = useState(false);
  const [category, setCategory] = useState(expense?.category ?? "Materials");
  const [when, setWhen] = useState(expense?.spent_on ?? todayISO());
  const [picking, setPicking] = useState(false);
  const [paid, setPaid] = useState<Expense["paid_by"]>(expense?.paid_by ?? null);
  const [note, setNote] = useState(expense?.note ?? startNote);
  const [receipt, setReceipt] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const recent = [...new Set(expenses.map((e) => e.store.trim()).filter(Boolean))].slice(0, 4);
  const today = todayISO();
  const yesterday = addDays(today, -1);
  const parsed = parsePrice(amount.replace(/^\$/, ""));
  const project = cards.find((c) => c.id === projectId);
  const projects = cards.filter((c) => !c.archived_at && c.status !== "done").slice(0, 40);

  async function save() {
    if (parsed === null || parsed === "bad") return setError("Type the amount, like 54.27.");
    setSaving(true);
    const fields = { store: store.trim(), amount: parsed, spent_on: when, category, paid_by: paid, note: note.trim(), card_id: projectId };
    if (expense) {
      actions.updateExpense(expense.id, fields);
      if (receipt) await actions.setExpenseReceipt(expense.id, receipt);
    } else await actions.createExpense(fields, receipt);
    onDone();
  }

  const pill = (on: boolean) =>
    `h-10 shrink-0 whitespace-nowrap rounded-md px-3.5 text-[14px] ${on ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface font-semibold"}`;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-4 pt-3 pb-28">
      <div className="grid h-11 grid-cols-[1fr_auto_1fr] items-center">
        <button type="button" onClick={onDone} className="justify-self-start text-[17px] text-accent">
          Cancel
        </button>
        <span className="text-[17px] font-semibold">{expense ? "Edit expense" : "New expense"}</span>
        {expense ? (
          <button
            type="button"
            onClick={() => {
              if (!confirm("Delete this expense?")) return;
              actions.deleteExpense(expense.id);
              onDone();
            }}
            className="justify-self-end text-[17px] text-err"
          >
            Delete
          </button>
        ) : (
          <span />
        )}
      </div>
      <div className="mt-2 text-center">
        <PopMenu
          label="Which project"
          buttonClassName="h-[30px] max-w-full truncate rounded-pill bg-surface px-3 text-[13px] font-semibold capitalize"
          items={[
            ...projects.map((c) => ({ label: c.title, checked: c.id === projectId, onClick: () => setProjectId(c.id) })),
            { label: "No project", checked: projectId === null, onClick: () => setProjectId(null) },
          ]}
        >
          {project?.title ?? "No project"} ▾
        </PopMenu>
        <label className="sr-only" htmlFor="expense-amount">
          Amount
        </label>
        <input
          id="expense-amount"
          autoFocus={!expense}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          onBlur={() => typeof parsed === "number" && setAmount(parsed.toFixed(2))}
          placeholder="$0.00"
          inputMode="decimal"
          className="block w-full bg-transparent pt-1 text-center text-[54px] font-semibold tabular-nums outline-none placeholder:text-overlay"
        />
      </div>

      <div className={`${sectionLabel} pt-2.5`}>Store</div>
      <div className="flex flex-wrap gap-2">
        {recent.map((r) => (
          <button key={r} type="button" onClick={() => (setStore(r), setTypingStore(false))} className={pill(store === r && !typingStore)}>
            {r}
          </button>
        ))}
        {typingStore || (!recent.includes(store) && store) ? (
          <input
            autoFocus={typingStore}
            value={store}
            onChange={(e) => setStore(e.target.value)}
            placeholder="Store name"
            aria-label="Store"
            className="h-10 min-w-40 flex-1 rounded-pill bg-surface px-3.5 text-[14px] font-semibold outline-none"
          />
        ) : (
          <button type="button" onClick={() => (setStore(""), setTypingStore(true))} className={pill(false)}>
            + Other
          </button>
        )}
      </div>

      <div className={`${sectionLabel} pt-3.5`}>Category</div>
      <div className="grid grid-cols-4 gap-2">
        {EXPENSE_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={category === c}
            onClick={() => setCategory(c)}
            className={`flex h-11 items-center justify-center gap-1.5 rounded-lg text-[13px] ${category === c ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface font-semibold"}`}
          >
            <span className="size-2 rounded-pill" style={{ background: category === c ? "currentColor" : catColor(c) }} />
            {c}
          </button>
        ))}
      </div>

      <div className="mt-3.5 flex gap-3.5">
        <div className="flex-1">
          <div className={sectionLabel}>When</div>
          <div className="flex gap-1.5">
            <button type="button" onClick={() => setWhen(today)} className={pill(when === today)}>
              Today
            </button>
            <button type="button" onClick={() => setWhen(yesterday)} className={pill(when === yesterday)}>
              Yesterday
            </button>
            <button
              type="button"
              aria-label="Pick a date"
              onClick={() => setPicking(true)}
              className={`flex h-10 min-w-10 items-center justify-center rounded-pill px-2.5 text-[14px] ${
                when !== today && when !== yesterday ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface text-accent"
              }`}
            >
              {when !== today && when !== yesterday ? shortDate(when) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
                  <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
                  <path d="M3.5 10h17M8 3v4M16 3v4" />
                </svg>
              )}
            </button>
          </div>
        </div>
        <div>
          <div className={sectionLabel}>Paid</div>
          <PaidPicker value={paid} onChange={setPaid} />
        </div>
      </div>

      <div className="mt-3.5 flex gap-2.5">
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          aria-label={expense?.receipt_path && !receipt ? "Replace the receipt photo" : "Add a receipt photo"}
          className={`flex h-[52px] shrink-0 items-center gap-2 rounded-lg px-4 text-[14px] font-semibold ${receipt ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface text-accent"}`}
        >
          <CameraGlyph size={20} /> {receipt ? "Added" : expense?.receipt_path ? "Replace" : "Receipt"}
        </button>
        <label className="flex h-[52px] min-w-0 flex-1 items-center rounded-lg bg-surface px-3.5">
          <span className="sr-only">Note</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted" />
        </label>
      </div>
      {error && <p role="alert" className="mt-2 text-[14px] font-semibold text-err">{error}</p>}

      <div className="fixed inset-x-4 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-30 mx-auto max-w-[528px]">
        <button
          type="button"
          disabled={saving}
          onClick={save}
          className="bg-accent hover:bg-accent-hover text-accent-ink h-14 w-full rounded-md text-[17px] font-semibold"
        >
          {saving ? "Saving…" : `Save${typeof parsed === "number" ? ` ${exact(parsed)}` : ""}`}
        </button>
      </div>
      {picking && <DateSheet value={when} onClose={() => setPicking(false)} onSave={(d) => d && setWhen(d)} />}
    </div>
  );
}

function PaidPicker({ value, onChange }: { value: Expense["paid_by"]; onChange: (p: Expense["paid_by"]) => void }) {
  return (
    <div className="flex gap-1.5">
      {([P1, P2] as const).map((p) => (
        <button
          key={p}
          type="button"
          aria-label={`${p === P1 ? "the owner" : "the other person"} paid`}
          aria-pressed={value === p}
          onClick={() => onChange(value === p ? null : p)}
          className="size-10 rounded-pill text-[14px] font-semibold text-paper"
          style={{
            background: p === P1 ? "var(--blue)" : "var(--pink)",
            border: value === p ? "3px solid var(--accent)" : "0",
            opacity: value && value !== p ? 0.5 : 1,
          }}
        >
          {p === P1 ? INITIAL1 : INITIAL2}
        </button>
      ))}
    </div>
  );
}

/** Scan receipt (?v=scan): the photo plus Store, Total and Date, filled by hand. */
export function ScanReceiptView({ card, onDone }: { card: Card; onDone: () => void }) {
  const { cards, actions } = useStore();
  const [photo, setPhoto] = useState<File | null>(null);
  const [store, setStore] = useState("");
  const [total, setTotal] = useState("");
  const [date, setDate] = useState(todayISO());
  const [picking, setPicking] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(card.id);
  const [category, setCategory] = useState("Materials");
  const [paid, setPaid] = useState<Expense["paid_by"]>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  // Fields the reader filled but isn't sure of get an amber "Check" border until edited.
  const [check, setCheck] = useState<{ store?: boolean; total?: boolean; date?: boolean }>({});
  const fileRef = useRef<HTMLInputElement>(null);

  async function pickPhoto(file: File | null) {
    setPhoto(file);
    if (!file) return;
    setReading(true);
    const guess = await readReceipt(file);
    setReading(false);
    if (!guess) return setError("Couldn't read this receipt. Type the store, total and date.");
    setError("");
    // Only fill what's still empty, so nothing typed gets replaced.
    if (guess.store) setStore((v) => v || guess.store);
    if (guess.total) setTotal((v) => v || guess.total);
    if (guess.date) setDate(guess.date);
    setCheck({ store: !!guess.store && !guess.sure.store, total: !!guess.total && !guess.sure.total, date: !guess.date });
  }

  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const parsed = parsePrice(total.replace(/^\$/, ""));
  const choices = [card, ...cards.filter((c) => c.id !== card.id && !c.archived_at && (c.status === "doing" || c.status === "todo"))].slice(0, 3);
  const target = cards.find((c) => c.id === projectId);

  async function save() {
    if (parsed === null || parsed === "bad") return setError("Type the total, like 86.42.");
    if (reading) return;
    setSaving(true);
    await actions.createExpense({ card_id: projectId, store: store.trim(), amount: parsed, spent_on: date, category, paid_by: paid, note: "" }, photo);
    onDone();
  }

  const field = "flex min-h-[50px] items-center gap-3 rounded-lg bg-surface px-3.5";
  const checkRing = (on?: boolean) => (on ? " ring-2 ring-warn" : "");
  const checkTag = (on?: boolean) => (on ? <span className="text-[12px] font-semibold text-warn">Check</span> : null);
  const pill = (on: boolean) => `h-10 shrink-0 whitespace-nowrap rounded-md px-3.5 text-[14px] capitalize ${on ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface font-semibold"}`;

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[560px] pb-28">
      <div className="relative flex h-[320px] items-end justify-center bg-shade pb-[18px]">
        <button type="button" onClick={onDone} className="absolute top-3 left-4 h-9 rounded-pill bg-paper/15 px-3.5 text-[15px] font-semibold text-paper">
          Cancel
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => pickPhoto(e.target.files?.[0] ?? null)} />
        {reading && (
          <span role="status" className="absolute top-3 left-1/2 -translate-x-1/2 rounded-pill bg-paper/15 px-3.5 py-2 text-[14px] font-semibold text-paper">
            Reading the receipt…
          </span>
        )}
        {preview ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- a local photo preview */}
            <img src={preview} alt="The receipt" className="max-h-[250px] max-w-[70%] rotate-[-1.5deg] object-contain shadow-raised" />
            <button type="button" onClick={() => fileRef.current?.click()} className="absolute top-3 right-4 h-9 rounded-pill bg-paper/15 px-3.5 text-[15px] font-semibold text-paper">
              Retake
            </button>
          </>
        ) : (
          <button type="button" onClick={() => fileRef.current?.click()} className="mb-24 flex flex-col items-center gap-2 text-paper">
            <span className="flex size-16 items-center justify-center rounded-pill bg-paper/15">
              <CameraGlyph size={30} />
            </span>
            <span className="text-[16px] font-semibold">Take a photo of the receipt</span>
          </button>
        )}
      </div>
      <div className="px-4 pt-3.5">
        <div className="flex flex-col gap-2">
          <label className={field + checkRing(check.store)}>
            <span className="size-2.5 rounded-pill bg-blue" />
            <span className="w-[52px] text-[14px] text-muted">Store</span>
            <input value={store} onChange={(e) => (setStore(e.target.value), setCheck((c) => ({ ...c, store: false })))} placeholder="The Home Depot" className="min-w-0 flex-1 bg-transparent text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-muted" />
            {checkTag(check.store)}
          </label>
          <label className={field + checkRing(check.total)}>
            <span className="size-2.5 rounded-pill bg-mauve" />
            <span className="w-[52px] text-[14px] text-muted">Total</span>
            <input value={total} onChange={(e) => (setTotal(e.target.value), setCheck((c) => ({ ...c, total: false })))} placeholder="$0.00" inputMode="decimal" className="min-w-0 flex-1 bg-transparent text-[18px] font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-muted" />
            {checkTag(check.total)}
          </label>
          <button type="button" onClick={() => (setPicking(true), setCheck((c) => ({ ...c, date: false })))} className={`${field} text-left${checkRing(check.date)}`}>
            <span className="size-2.5 rounded-pill bg-yellow" />
            <span className="w-[52px] text-[14px] text-muted">Date</span>
            <span className="flex-1 text-[16px] font-semibold">{fromISO(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
            {checkTag(check.date)}
          </button>
        </div>
        <div className={`${sectionLabel} pt-3.5`}>Which project</div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {choices.map((c) => (
            <button key={c.id} type="button" onClick={() => setProjectId(c.id)} className={pill(projectId === c.id)}>
              {c.title}
            </button>
          ))}
        </div>
        <div className="mt-2.5 flex items-center gap-2">
          {EXPENSE_CATEGORIES.map((c) => (
            <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={`h-10 flex-1 rounded-md text-[12px] ${category === c ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface font-semibold"}`}>
              {c}
            </button>
          ))}
        </div>
        <div className="mt-2.5 flex items-center gap-2">
          <span className="flex-1 text-[13px] font-semibold tracking-[0.6px] text-muted uppercase">Paid</span>
          <PaidPicker value={paid} onChange={setPaid} />
        </div>
        {error && <p role="alert" className="mt-2 text-[14px] font-semibold text-err">{error}</p>}
      </div>
      <div className="fixed inset-x-4 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-30 mx-auto max-w-[528px]">
        <button type="button" disabled={saving || reading} onClick={save} className="bg-accent hover:bg-accent-hover text-accent-ink h-14 w-full truncate rounded-md px-4 text-[17px] font-semibold">
          {saving ? "Saving…" : <>Save to <span className="capitalize">{target?.title ?? "no project"}</span></>}
        </button>
      </div>
      {picking && <DateSheet value={date} onClose={() => setPicking(false)} onSave={(d) => d && setDate(d)} />}
    </div>
  );
}
