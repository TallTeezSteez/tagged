"use client";

// Scan receipt and Add expense for Finance: the
// photo (read on the phone for store, total and date), the spending category, an optional
// project, who paid and a note. Saved to the same expenses table the projects use, so it
// shows on the project too and updates spending right away.
import { P1, P2, NAME1, NAME2, INITIAL1, INITIAL2 } from "@/lib/people";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { CameraGlyph } from "@/components/project/money";
import { PopMenu } from "@/components/project/pop-menu";
import { DateSheet } from "@/components/date-sheet";
import { Switch } from "@/components/switch";
import { useFinance } from "@/lib/finance";
import { useStore } from "@/lib/store";
import { readReceipt } from "@/lib/receipt-read";
import { parsePrice } from "@/lib/shopping";
import { todayISO } from "@/lib/dates";
import { budgetCategory, cents } from "@/lib/finance-math";
import type { Expense } from "@/lib/types";

const GUESS: [RegExp, string][] = [
  [/smith|walmart|costco|target|harmons|winco|kroger|sprouts|trader|aldi|grocery/i, "Groceries"],
  [/maverik|chevron|shell|sinclair|exxon|conoco|phillips|7-eleven|circle k|gas/i, "Gas"],
  [/home depot|lowe|sherwin|ace hardware|menards|harbor freight/i, "Home projects"],
  [/costa vida|cafe rio|chick|mcdonald|wendy|taco|pizza|cafe|grill|restaurant|starbucks|subway|in-n-out|cubby/i, "Eating out"],
  [/autozone|o'?reilly|jiffy|discount tire|les schwab|napa/i, "Car upkeep"],
];
const guessCategory = (store: string, cats: string[]) => {
  const hit = GUESS.find(([re]) => re.test(store))?.[1];
  return hit && cats.includes(hit) ? hit : null;
};

export function FinanceExpenseForm({
  mode,
  expenseId,
  note: startNote = "",
  todoId = null,
  back = null,
}: {
  mode: "scan" | "add";
  expenseId?: string | null;
  /** A new expense's starting note (an Area to-do's name). */
  note?: string;
  /** The Area to-do it's for, saved as todo_id (todo_extras migration). */
  todoId?: string | null;
  /** Where to go after saving (back to the to-do's Area). */
  back?: string | null;
}) {
  const router = useRouter();
  const { cards, expenses, actions } = useStore();
  const fin = useFinance();
  const editing = expenses.find((e) => e.id === expenseId) ?? null;
  const cats = [...fin.plan].sort((a, b) => a.position - b.position).map((p) => p.category);
  const [photo, setPhoto] = useState<File | null>(null);
  const [store, setStore] = useState(editing?.store ?? "");
  const [total, setTotal] = useState(editing ? editing.amount.toFixed(2) : "");
  const [date, setDate] = useState(editing?.spent_on ?? todayISO());
  const [picking, setPicking] = useState(false);
  const [category, setCategory] = useState<string | null>(editing ? budgetCategory(editing, fin.plan) : null);
  const [projectId, setProjectId] = useState<string | null>(editing?.card_id ?? null);
  const [paid, setPaid] = useState<Expense["paid_by"]>(editing?.paid_by ?? fin.me);
  const [note, setNote] = useState(editing?.note ?? startNote);
  const [business, setBusiness] = useState(editing?.business ?? false);
  const lastBusiness = expenses.find((x) => x.business && x.business_name)?.business_name ?? "";
  const [businessName, setBusinessName] = useState(editing?.business_name ?? lastBusiness);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [check, setCheck] = useState<{ store?: boolean; total?: boolean; date?: boolean }>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const projects = cards.filter((c) => !c.archived_at && c.status !== "done");
  const project = cards.find((c) => c.id === projectId);
  const parsed = parsePrice(total);
  const chosen = category ?? (projectId ? "Home projects" : guessCategory(store, cats) ?? "Other");
  const done = () => (editing ? router.back() : router.push(back ?? "/finance/spending"));

  async function pickPhoto(file: File | null) {
    setPhoto(file);
    if (!file || mode !== "scan") return;
    setReading(true);
    const guess = await readReceipt(file);
    setReading(false);
    if (!guess) return setError("Couldn't read this receipt. Type the store, total and date.");
    setError("");
    if (guess.store) setStore((v) => v || guess.store);
    if (guess.total) setTotal((v) => v || guess.total);
    if (guess.date) setDate(guess.date);
    setCheck({ store: !!guess.store && !guess.sure.store, total: !!guess.total && !guess.sure.total, date: !guess.date });
  }

  async function save() {
    if (parsed === null || parsed === "bad") return setError("Type the total, like 86.42.");
    if (reading) return;
    setSaving(true);
    const fields = {
      store: store.trim(),
      amount: parsed,
      spent_on: date,
      // The project screens' own category; Finance counts budget_category.
      category: projectId ? (editing?.card_id === projectId ? editing.category : "Materials") : chosen,
      budget_category: chosen,
      paid_by: paid,
      note: note.trim(),
      card_id: projectId,
      ...(todoId && !editing ? { todo_id: todoId } : {}),
      // Only sent when it's a write-off, so saving works the same before the column exists.
      ...(business || editing?.business ? { business, business_name: business ? businessName.trim() || null : null } : {}),
    };
    if (editing) {
      actions.updateExpense(editing.id, fields);
      if (photo) await actions.setExpenseReceipt(editing.id, photo);
    } else await actions.createExpense(fields, photo);
    done();
  }

  const field = "flex min-h-[50px] items-center gap-3 rounded-lg bg-surface px-3.5";
  const ring = (on?: boolean) => (on ? " ring-2 ring-warn" : "");
  const tag = (on?: boolean) => (on ? <span className="text-[12px] font-semibold text-warn">Check</span> : null);
  const pill = (on: boolean) => `h-10 shrink-0 whitespace-nowrap rounded-md px-3.5 text-[14px] ${on ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface font-semibold"}`;
  const label = "px-1 pb-2 pt-3.5 text-[13px] font-semibold tracking-[0.6px] text-muted uppercase";

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[560px] pb-28">
      <div className="relative flex h-[300px] items-end justify-center bg-shade pb-4">
        <button type="button" onClick={done} className="absolute top-3 left-4 h-9 rounded-pill bg-paper/15 px-3.5 text-[15px] font-semibold text-paper">
          Cancel
        </button>
        <span className="absolute top-4 left-1/2 -translate-x-1/2 text-[15px] font-semibold text-paper">{editing ? "Edit expense" : mode === "scan" ? "Scan receipt" : "New expense"}</span>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => pickPhoto(e.target.files?.[0] ?? null)} />
        {reading && <span role="status" className="absolute top-14 left-1/2 -translate-x-1/2 rounded-pill bg-paper/15 px-3.5 py-2 text-[14px] font-semibold text-paper">Reading the receipt…</span>}
        {preview ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- a local photo preview */}
            <img src={preview} alt="The receipt" className="max-h-[220px] max-w-[70%] rotate-[-1.5deg] object-contain shadow-raised" />
            <button type="button" onClick={() => fileRef.current?.click()} className="absolute top-3 right-4 h-9 rounded-pill bg-paper/15 px-3.5 text-[15px] font-semibold text-paper">
              Retake
            </button>
          </>
        ) : (
          <button type="button" onClick={() => fileRef.current?.click()} className="mb-20 flex flex-col items-center gap-2 text-paper">
            <span className="flex size-16 items-center justify-center rounded-pill bg-paper/15">
              <CameraGlyph size={30} />
            </span>
            <span className="text-[16px] font-semibold">{editing?.receipt_path ? "Replace the receipt photo" : mode === "scan" ? "Take a photo of the receipt" : "Add a receipt photo (optional)"}</span>
          </button>
        )}
      </div>
      <div className="px-4 pt-3.5">
        <div className="flex flex-col gap-2">
          <label className={field + ring(check.store)}>
            <span className="size-2.5 rounded-pill bg-blue" />
            <span className="w-[52px] text-[14px] text-muted">Store</span>
            <input value={store} onChange={(e) => (setStore(e.target.value), setCheck((c) => ({ ...c, store: false })))} placeholder="Smith's" className="min-w-0 flex-1 bare bg-transparent text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-muted" />
            {tag(check.store)}
          </label>
          <label className={field + ring(check.total)}>
            <span className="size-2.5 rounded-pill bg-mauve" />
            <span className="w-[52px] text-[14px] text-muted">Total</span>
            <input value={total} onChange={(e) => (setTotal(e.target.value), setCheck((c) => ({ ...c, total: false })))} placeholder="$0.00" inputMode="decimal" className="min-w-0 flex-1 bare bg-transparent text-[18px] font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-muted" />
            {tag(check.total)}
          </label>
          <button type="button" onClick={() => (setPicking(true), setCheck((c) => ({ ...c, date: false })))} className={`${field} text-left${ring(check.date)}`}>
            <span className="size-2.5 rounded-pill bg-yellow" />
            <span className="w-[52px] text-[14px] text-muted">Date</span>
            <span className="flex-1 text-[16px] font-semibold">{new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
            {tag(check.date)}
          </button>
        </div>
        <div className={label}>Category</div>
        <div className="flex flex-wrap gap-2">
          {cats.map((c) => (
            <button key={c} type="button" aria-pressed={chosen === c} onClick={() => setCategory(c)} className={`${pill(chosen === c)} flex items-center gap-1.5`}>
              <span className="size-2 rounded-pill" style={{ background: chosen === c ? "currentColor" : fin.plan.find((p) => p.category === c)?.color }} />
              {c}
            </button>
          ))}
        </div>
        <div className="flex items-end gap-3">
          <div className="min-w-0 flex-1">
            <div className={label}>
              Project <span className="font-semibold tracking-normal normal-case">(optional)</span>
            </div>
            <PopMenu
              label="Which project"
              buttonClassName="h-10 max-w-full truncate rounded-pill bg-surface px-3.5 text-[14px] font-semibold capitalize"
              items={[{ label: "No project", checked: !projectId, onClick: () => setProjectId(null) }, ...projects.map((c) => ({ label: c.title, checked: c.id === projectId, onClick: () => setProjectId(c.id) }))]}
            >
              {project?.title ?? "None"} ▾
            </PopMenu>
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
                  className="size-10 rounded-pill text-[14px] font-semibold text-paper"
                  style={{ background: p === P1 ? "var(--blue)" : "var(--pink)", border: paid === p ? "3px solid var(--accent)" : "0", opacity: paid && paid !== p ? 0.5 : 1 }}
                >
                  {p === P1 ? INITIAL1 : INITIAL2}
                </button>
              ))}
            </div>
          </div>
        </div>
        <label className="mt-3 flex h-[52px] items-center rounded-lg bg-surface px-3.5">
          <span className="sr-only">Note</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className="min-w-0 flex-1 bare bg-transparent text-[15px] outline-none placeholder:text-muted" />
        </label>
        <div className="mt-3 rounded-lg bg-surface">
          <div className="flex min-h-[52px] items-center gap-3 px-3.5">
            <span className="flex-1">
              <span className="block text-[15px] font-semibold">Business write-off</span>
              <span className="block text-[12px] text-muted">Shows in Taxes for your preparer</span>
            </span>
            <Switch on={business} onChange={setBusiness} label="Business write-off" />
          </div>
          {business && (
            <label className="flex h-12 items-center border-t border-line-soft px-3.5">
              <span className="w-[86px] text-[14px] text-muted">Business</span>
              <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Company name" className="min-w-0 flex-1 bare bg-transparent text-[15px] font-semibold outline-none placeholder:font-normal placeholder:text-muted" />
            </label>
          )}
        </div>
        {error && <p role="alert" className="mt-2 text-[14px] font-semibold text-err">{error}</p>}
      </div>
      <div className="fixed inset-x-4 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-30 mx-auto max-w-[528px]">
        <button type="button" disabled={saving || reading} onClick={save} className="bg-accent hover:bg-accent-hover text-accent-ink h-14 w-full truncate rounded-md px-4 text-[17px] font-semibold">
          {saving ? "Saving…" : `Save${typeof parsed === "number" ? ` ${cents(parsed)}` : ""} to ${project ? project.title : chosen}`}
        </button>
      </div>
      {picking && <DateSheet value={date} onClose={() => setPicking(false)} onSave={(d) => d && setDate(d)} />}
    </div>
  );
}
