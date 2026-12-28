"use client";

// Budget and Expenses on an open Projects card (design/Tagged 3 Lists, "Project" and
// "Add expense" screens): the budget with a spent bar split by category, the expense list
// (store, date, who paid, amount, receipt), and the Add expense sheet. Hidden until the
// project_expenses_and_headings migration is applied (the card page checks `expensesReady`).

import { P1, P2, NAME1, NAME2, INITIAL1, INITIAL2 } from "@/lib/people";
import { useEffect, useRef, useState } from "react";
import { Sheet } from "@/components/sheet";
import { CameraIcon, PencilIcon, TrashIcon } from "@/components/icons";
import { money, parsePrice } from "@/lib/shopping";
import { expensesFor, useStore } from "@/lib/store";
import { addDays, shortDate, todayISO, parseTyped, typedDate } from "@/lib/dates";
import { EXPENSE_CATEGORIES, type Card, type Expense } from "@/lib/types";
import { SectionLabel } from "./window";

export const CATEGORY_COLOR: Record<string, string> = {
  Materials: "var(--cat-materials)",
  Tools: "var(--cat-tools)",
  Labor: "var(--cat-labor)",
  Other: "var(--cat-other)",
};
const catColor = (c: string) => CATEGORY_COLOR[c] ?? CATEGORY_COLOR.Other;

export function spentByCategory(list: Expense[]) {
  const by = new Map<string, number>();
  for (const e of list) by.set(e.category, Math.round(((by.get(e.category) ?? 0) + e.amount) * 100) / 100);
  return [...by.entries()].sort((a, b) => b[1] - a[1]);
}

export function ExpensesSection({ card }: { card: Card }) {
  const { expenses, actions } = useStore();
  const list = expensesFor(expenses, card.id).sort(
    (a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at),
  );
  const spent = Math.round(list.reduce((n, e) => n + e.amount, 0) * 100) / 100;
  const budget = card.budget ?? null;
  const cats = spentByCategory(list);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [receipts, setReceipts] = useState<Record<string, string>>({});

  // Signed links for receipt photos (the bucket is private).
  const paths = list.map((e) => e.receipt_path).filter((p): p is string => !!p);
  const key = paths.join(",");
  useEffect(() => {
    if (!key) return;
    let live = true;
    actions.photoUrls(key.split(",")).then((u) => live && setReceipts(u));
    return () => {
      live = false;
    };
  }, [key, actions]);

  const left = budget !== null ? Math.round((budget - spent) * 100) / 100 : null;
  const scale = Math.max(budget ?? 0, spent) || 1;

  return (
    <section aria-label="Budget and expenses">
      <SectionLabel count={list.length ? money(spent) : undefined}>Budget and expenses</SectionLabel>
      <div className="bg-surface/30 border border-line-soft rounded-2xl px-4 pt-3 pb-3">
        <div className="flex items-baseline gap-2">
          <span className="text-[26px] font-semibold tabular-nums">{money(spent)}</span>
          <span className="flex-1 text-[14px] text-muted">
            {budget !== null ? `of ${money(budget)}` : "spent"}
          </span>
          <button type="button" onClick={() => setBudgetOpen(true)} className="text-[14px] font-semibold text-accent">
            {budget !== null ? "Edit budget" : "Set budget"}
          </button>
        </div>
        {(budget !== null || spent > 0) && (
          <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-pill bg-line" aria-hidden>
            {cats.map(([c, n]) => (
              <span key={c} style={{ width: `${(n / scale) * 100}%`, background: catColor(c) }} />
            ))}
          </div>
        )}
        {(cats.length > 0 || left !== null) && (
          <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-[13px] text-muted">
            <span>{cats.map(([c, n]) => `${c} ${money(n)}`).join(" · ")}</span>
            {left !== null && (
              <span className={`font-semibold ${left < 0 ? "text-err" : "text-ok"}`}>
                {left < 0 ? `${money(-left)} over` : `${money(left)} left`}
              </span>
            )}
          </div>
        )}

        {list.length > 0 && (
          <ul className="mt-2">
            {list.map((e) => (
              <li key={e.id} className="flex min-h-12 items-center gap-3 border-t border-line-soft">
                <span className="size-2 shrink-0 rounded-pill" style={{ background: catColor(e.category) }} />
                <span className="min-w-0 flex-1 py-2">
                  <span className="block truncate text-[15px] font-semibold">{e.store || e.category}</span>
                  <span className="block truncate text-[12px] text-muted">
                    {shortDate(e.spent_on)}
                    {e.paid_by ? ` · ${e.paid_by === P1 ? NAME1 : NAME2}` : ""}
                    {e.note ? ` · ${e.note}` : ""}
                  </span>
                </span>
                {e.receipt_path && receipts[e.receipt_path] && (
                  <a
                    href={receipts[e.receipt_path]}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open the receipt from ${e.store || "this expense"}`}
                    className="size-9 shrink-0 overflow-hidden rounded-sm bg-line"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img loading="lazy" decoding="async" src={receipts[e.receipt_path]} alt="" className="size-full object-cover" />
                  </a>
                )}
                <span className="shrink-0 text-[15px] font-semibold tabular-nums">{money(e.amount)}</span>
                <button
                  type="button"
                  aria-label={`Edit ${e.store || "expense"}`}
                  onClick={() => setEditing(e)}
                  className="bg-surface/50 border border-line-soft flex size-9 shrink-0 items-center justify-center rounded-md text-accent"
                >
                  <PencilIcon className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <button
          type="button"
          onClick={() => setAdding(true)}
          className="bg-accent hover:bg-accent-hover text-accent-ink mt-2.5 flex min-h-11 w-fit items-center gap-2 rounded-md px-5 text-[15px] font-semibold"
        >
          <CameraIcon className="size-4" /> Add expense
        </button>
      </div>

      {(adding || editing) && (
        <ExpenseSheet
          card={card}
          expense={editing}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}
      {budgetOpen && (
        <BudgetSheet
          value={budget}
          onClose={() => setBudgetOpen(false)}
          onSave={(b) => actions.updateCard(card.id, { budget: b })}
        />
      )}
    </section>
  );
}

function BudgetSheet({ value, onClose, onSave }: { value: number | null; onClose: () => void; onSave: (b: number | null) => void }) {
  const [text, setText] = useState(value !== null ? String(value) : "");
  const [error, setError] = useState("");
  return (
    <Sheet open onClose={onClose} title="Budget">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const n = parsePrice(text);
          if (n === "bad") return setError("Type the budget as a number, like 1800.");
          onSave(n);
          onClose();
        }}
      >
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="$ Budget for this project"
          aria-label="Budget in dollars"
          inputMode="decimal"
          className="bg-field border border-line w-full rounded-md px-5 py-3.5 text-lg outline-none"
        />
        <p className="mt-2 text-sm text-muted">Leave it empty for no budget.</p>
        {error && <p role="alert" className="mt-1 text-[13px] font-semibold text-err">{error}</p>}
        <button type="submit" className="bg-accent hover:bg-accent-hover text-accent-ink mt-4 min-h-13 w-full rounded-md text-lg font-semibold">
          Save
        </button>
      </form>
    </Sheet>
  );
}

/** Add or edit an expense: amount, store (with recent stores to tap), category, when, who
 * paid, an optional receipt photo, and a note. */
export function ExpenseSheet({
  card,
  expense,
  onClose,
}: {
  card: Card | null;
  expense: Expense | null;
  onClose: () => void;
}) {
  const { expenses, actions } = useStore();
  const [amount, setAmount] = useState(expense ? String(expense.amount) : "");
  const [store, setStore] = useState(expense?.store ?? "");
  const [category, setCategory] = useState(expense?.category ?? "Materials");
  const [when, setWhen] = useState(expense?.spent_on ?? todayISO());
  const [typedWhen, setTypedWhen] = useState("");
  const [paid, setPaid] = useState<Expense["paid_by"]>(expense?.paid_by ?? null);
  const [note, setNote] = useState(expense?.note ?? "");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // The five stores used most recently, to tap instead of typing.
  const recent = [...new Set(expenses.map((e) => e.store.trim()).filter(Boolean))].slice(0, 5);
  const today = todayISO();
  const yesterday = addDays(today, -1);
  const parsed = parsePrice(amount);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (parsed === null || parsed === "bad") return setError("Type the amount, like 54.27.");
    setSaving(true);
    const fields = { store: store.trim(), amount: parsed, spent_on: when, category, paid_by: paid, note: note.trim() };
    if (expense) actions.updateExpense(expense.id, fields);
    else await actions.createExpense({ ...fields, card_id: card?.id ?? null }, receipt);
    onClose();
  }

  const chip = (on: boolean) =>
    `flex min-h-10 items-center gap-1.5 rounded-md px-4 text-[14px] font-semibold ${on ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/50 border border-line-soft text-ink"}`;
  const label = "mt-4 mb-1.5 px-1 text-[12px] font-semibold tracking-wide text-muted uppercase";

  return (
    <Sheet open onClose={onClose} title={expense ? "Edit expense" : "New expense"}>
      <form onSubmit={save}>
        {card && <p className="mb-2 text-sm text-muted">For {card.title}</p>}
        <input
          autoFocus={!expense}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="$0.00"
          aria-label="Amount in dollars"
          inputMode="decimal"
          className="bg-field border border-line w-full rounded-lg px-5 py-3 text-[30px] font-semibold tabular-nums outline-none"
        />

        <div className={label}>Store</div>
        <input
          value={store}
          onChange={(e) => setStore(e.target.value)}
          placeholder="Where (Home Depot, Lowe's…)"
          aria-label="Store"
          className="bg-field border border-line w-full rounded-lg px-4 py-3 text-base outline-none"
        />
        {recent.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {recent.map((r) => (
              <button key={r} type="button" onClick={() => setStore(r)} className={chip(store === r)}>
                {r}
              </button>
            ))}
          </div>
        )}

        <div className={label}>Category</div>
        <div className="flex flex-wrap gap-1.5">
          {EXPENSE_CATEGORIES.map((c) => (
            <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={chip(category === c)}>
              <span className="size-2 rounded-pill" style={{ background: catColor(c) }} />
              {c}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-x-6">
          <div>
            <div className={label}>When</div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => setWhen(today)} className={chip(when === today)}>Today</button>
              <button type="button" onClick={() => setWhen(yesterday)} className={chip(when === yesterday)}>Yesterday</button>
              <input
                value={typedWhen || (when !== today && when !== yesterday ? typedDate(when) : "")}
                onChange={(e) => {
                  setTypedWhen(e.target.value);
                  const d = parseTyped(e.target.value);
                  if (d) setWhen(d);
                }}
                placeholder="MM/DD/YYYY"
                aria-label="Another date"
                inputMode="numeric"
                className="bg-field border border-line w-32 rounded-md px-4 py-2 text-[14px] outline-none"
              />
            </div>
          </div>
          <div>
            <div className={label}>Paid</div>
            <div className="flex gap-1.5">
              {([P1, P2] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-label={`${p === P1 ? NAME1 : NAME2} paid`}
                  aria-pressed={paid === p}
                  onClick={() => setPaid(paid === p ? null : p)}
                  className={`flex size-10 items-center justify-center rounded-md text-[15px] font-semibold ${paid === p ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/50 border border-line-soft text-ink"}`}
                >
                  {p === P1 ? INITIAL1 : INITIAL2}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 flex gap-2">
          {!expense && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => setReceipt(e.target.files?.[0] ?? null)}
              />
              <button type="button" onClick={() => fileRef.current?.click()} className={`${chip(!!receipt)} shrink-0`}>
                <CameraIcon className="size-4" /> {receipt ? "Receipt added" : "Receipt"}
              </button>
            </>
          )}
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note (optional)"
            aria-label="Note"
            className="bg-field border border-line min-w-0 flex-1 rounded-md px-4 py-2 text-[15px] outline-none"
          />
        </div>

        {error && <p role="alert" className="mt-2 text-[13px] font-semibold text-err">{error}</p>}
        <div className="mt-5 flex gap-2">
          <button
            type="submit"
            disabled={saving}
            className="bg-accent hover:bg-accent-hover text-accent-ink min-h-13 flex-1 rounded-md text-lg font-semibold"
          >
            {saving ? "Saving…" : `Save${typeof parsed === "number" ? ` ${money(parsed)}` : ""}`}
          </button>
          {expense && (
            <button
              type="button"
              onClick={() => {
                actions.deleteExpense(expense.id);
                onClose();
              }}
              className="bg-surface/50 border border-line-soft flex min-h-13 items-center gap-2 rounded-md px-5 text-[15px] font-semibold text-err"
            >
              <TrashIcon className="size-4" /> Delete
            </button>
          )}
        </div>
      </form>
    </Sheet>
  );
}
