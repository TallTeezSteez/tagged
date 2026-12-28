"use client";

// Spending: every expense (scanned receipts, typed-in ones, and
// the project expenses), plan vs actual by category, by project or by month. Counted by
// spending category, never by how it was paid, so a card payment can't count twice.
import { P1, NAME1, NAME2 } from "@/lib/people";
import tokens from "../../../../../theme/tokens.json";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { CameraGlyph } from "@/components/project/money";
import { PopMenu } from "@/components/project/pop-menu";
import { IosSegmented, Pie } from "@/components/ios";
import { Sheet } from "@/components/sheet";
import { BillIcon, ExpenseRows, FinancePage, GroupLabel, MoneyField, PlanBar, moneyText, parseMoney, planNote } from "@/components/finance/parts";
import { monthName, useFinanceNumbers } from "@/components/finance/use-numbers";
import { useFinance } from "@/lib/finance";
import { useStore } from "@/lib/store";
import { addMonthsISO, billMonthly, cents, dollars, frequencyLabel, round2 } from "@/lib/finance-math";
import { askConfirm } from "@/lib/notice";

// New plan rows get a color from the shared theme (its data file, since the color is saved with the row).
const T = tokens.mocha;
const COLORS = [T.green, T.yellow, T.pink, T.teal, T.blue, T.peach, T.mauve, T.subtle];

export default function SpendingPage() {
  return (
    <Suspense>
      <Spending />
    </Suspense>
  );
}

function Spending() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const month = /^\d{4}-\d{2}$/.test(params.get("m") ?? "") ? params.get("m")! : undefined;
  const n = useFinanceNumbers(month);
  const { cards } = useStore();
  const group = (params.get("g") as "category" | "project" | "month") || "category";
  const cat = params.get("c");
  const [planOpen, setPlanOpen] = useState(false);
  const set = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    router.replace(q.size ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  const inMonth = n.expenses.filter((e) => e.spent_on.startsWith(n.month));
  const list = cat ? inMonth.filter((e) => n.categoryOf(e) === cat) : inMonth;
  const monthsBack = Array.from({ length: 12 }, (_, i) => addMonthsISO(`${n.today.slice(0, 7)}-01`, -i).slice(0, 7));
  const byProject = [...new Set(inMonth.filter((e) => e.card_id && !n.privateIds.has(e.id)).map((e) => e.card_id!))]
    .map((id) => ({ card: cards.find((c) => c.id === id), total: round2(inMonth.filter((e) => e.card_id === id).reduce((t, e) => t + e.amount, 0)) }))
    .filter((x) => x.card)
    .sort((a, b) => b.total - a.total);
  const byMonth = monthsBack.map((m) => ({ m, total: round2(n.expenses.filter((e) => e.spent_on.startsWith(m)).reduce((t, e) => t + e.amount, 0)) }));
  const maxMonth = Math.max(1, ...byMonth.map((x) => x.total));
  const unplannedTotal = round2(n.unplanned.reduce((t, r) => t + r.over, 0));
  // Bills marked Paid from Spending (the haircut): they're part of Moves to Spending on each
  // paycheck, on top of the plan, so they show here too.
  const spendBills = n.fin.bills.filter((b) => b.active && b.account === "spending");
  const spendBillsMonth = round2(spendBills.reduce((t, b) => t + billMonthly(b), 0));

  function csv() {
    const rows = [["Date", "Store", "Amount", "Category", "Paid by", "Project", "Note"]];
    for (const e of inMonth) {
      if (n.privateIds.has(e.id)) continue;
      rows.push([e.spent_on, e.store, e.amount.toFixed(2), n.categoryOf(e), e.paid_by ?? "", cards.find((c) => c.id === e.card_id)?.title ?? "", e.note]);
    }
    const text = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `spending-${n.month}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <FinancePage
      title="Spending"
      right={
        <>
          <PopMenu
            label="Month"
            align="right"
            buttonClassName="h-[34px] rounded-pill bg-surface px-3 text-[14px] font-semibold"
            items={monthsBack.map((m) => ({ label: monthName(m, { month: "long", year: "numeric" }), checked: m === n.month, onClick: () => set({ m: m === n.today.slice(0, 7) ? null : m }) }))}
          >
            {monthName(n.month)} ▾
          </PopMenu>
          <Link href="/finance/scan" aria-label="Scan receipt" className="bg-accent hover:bg-accent-hover text-accent-ink flex size-9 items-center justify-center rounded-md">
            <CameraGlyph size={18} />
          </Link>
        </>
      }
    >
      <section className="mt-3 rounded-lg bg-surface px-4 py-3.5">
        <div className="flex items-baseline gap-1.5">
          <span className="text-[32px] font-semibold tabular-nums">{dollars(n.spent)}</span>
          <span className="flex-1 text-[15px] text-muted">of {dollars(n.plan)} plan</span>
          <button type="button" onClick={() => setPlanOpen(true)} className="text-[14px] font-semibold text-accent">
            Edit plan
          </button>
        </div>
        {unplannedTotal > 0 ? (
          <>
            <div className="mt-0.5 text-[14px] font-semibold text-err">{dollars(unplannedTotal)} went past the plan</div>
            <div className="text-[13px] text-muted">{n.unplanned.map((r) => `${r.category} ${dollars(r.over)}`).join(" · ")}</div>
          </>
        ) : (
          <div className="mt-0.5 text-[14px] font-semibold text-ok">On plan so far</div>
        )}
      </section>

      <IosSegmented
        className="mt-3"
        label="Group by"
        value={group}
        onChange={(g) => set({ g: g === "category" ? null : g, c: null })}
        options={[
          ["category", "By category"],
          ["project", "By project"],
          ["month", "By month"],
        ]}
      />

      <div className="lg:flex lg:items-start lg:gap-6">
        <div className="min-w-0 lg:w-[420px] lg:shrink-0 xl:w-[480px]">
          {group === "category" && (
            <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft mt-3 overflow-hidden">
              {n.spending.map((r) => {
                const note = planNote(r.plan, r.actual);
                const on = cat === r.category;
                return (
                  <button key={r.category} type="button" onClick={() => set({ c: on ? null : r.category })} className={`block w-full px-3.5 py-2.5 text-left ${on ? "bg-accent-soft" : ""}`}>
                    <div className="flex items-center gap-2.5">
                      <span className="size-2.5 rounded-pill" style={{ background: r.color }} />
                      <span className="flex-1 text-[16px] font-semibold">{r.category}</span>
                      <span className="text-right">
                        <span className={`block text-[16px] font-semibold tabular-nums ${note.over ? "text-err" : ""}`}>{dollars(r.actual)}</span>
                        <span className={`block text-[12px] ${note.over ? "font-semibold text-err" : "text-muted"}`}>{r.plan ? `${note.over ? note.text : `of ${dollars(r.plan)}`}` : "no plan"}</span>
                      </span>
                    </div>
                    <div className="mt-1.5 pl-5">
                      <PlanBar plan={r.plan} actual={r.actual} height={6} />
                    </div>
                  </button>
                );
              })}
              {!n.spending.length && <p className="px-3.5 py-3 text-[14px] text-muted">Nothing spent this month.</p>}
            </section>
          )}
          {group === "category" && spendBills.length > 0 && (
            <>
              <GroupLabel label="BILLS PAID FROM SPENDING" right={<span className="text-[13px] font-semibold text-muted">{cents(spendBillsMonth)} a month</span>} />
              <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
                {spendBills.map((b) => (
                  <Link key={b.id} href={`/finance/bills?b=${b.id}`} className="flex min-h-[52px] items-center gap-3 px-3.5 py-2">
                    <BillIcon name={b.name} category={b.category} link={b.link} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-semibold">{b.name}</span>
                      <span className="block text-[13px] text-muted">
                        {cents(b.amount)} · {frequencyLabel(b.per_year).toLowerCase()} · {b.who === "both" ? "shared" : b.who === P1 ? NAME1 : NAME2}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="block text-[16px] font-semibold tabular-nums">{cents(billMonthly(b))}</span>
                      <span className="block text-[12px] text-muted">a month</span>
                    </span>
                  </Link>
                ))}
              </section>
              <p className="px-1.5 pt-1.5 text-[13px] leading-[18px] text-muted">
                These come out of the Spending account, so each paycheck&apos;s Moves to Spending covers them on top of the plan: {dollars(n.plan)} for the plan and {cents(spendBillsMonth)} for these, {cents(round2(n.plan + spendBillsMonth))} a month in all. To move one to Bills, open it and change Paid from.
              </p>
            </>
          )}
          {group === "project" && (
            <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft mt-3 overflow-hidden">
              {byProject.map(({ card, total }) => (
                <Link key={card!.id} href={`/projects/${card!.id}`} className="flex min-h-[52px] items-center gap-3 px-3.5">
                  <Pie fraction={0} size={24} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[16px] font-semibold capitalize">{card!.title}</span>
                    {card!.budget ? <span className="block text-[13px] text-muted">Budget {dollars(card!.budget)}</span> : null}
                  </span>
                  <span className="text-[16px] font-semibold tabular-nums">{dollars(total)}</span>
                </Link>
              ))}
              {!byProject.length && <p className="px-3.5 py-3 text-[14px] text-muted">No project spending this month.</p>}
            </section>
          )}
          {group === "month" && (
            <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft mt-3 overflow-hidden px-3.5">
              {byMonth.map(({ m, total }) => (
                <button key={m} type="button" onClick={() => set({ m: m === n.today.slice(0, 7) ? null : m, g: null })} className="block w-full py-2.5 text-left">
                  <div className="flex items-baseline">
                    <span className="flex-1 text-[15px] font-semibold">{monthName(m, { month: "long", year: "numeric" })}</span>
                    <span className="text-[15px] font-semibold tabular-nums">{dollars(total)}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-pill bg-line">
                    <div className="h-full rounded-pill" style={{ width: `${(total / maxMonth) * 100}%`, background: m === n.month ? "var(--accent)" : "var(--accent-soft)" }} />
                  </div>
                </button>
              ))}
            </section>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <GroupLabel
            label={cat ? `${cat.toUpperCase()} · ${monthName(n.month).toUpperCase()}` : `EVERY EXPENSE · ${monthName(n.month).toUpperCase()}`}
            count={list.length}
            right={
              <span className="flex gap-3">
                {cat && (
                  <button type="button" onClick={() => set({ c: null })} className="text-[13px] font-semibold text-accent">
                    Show all
                  </button>
                )}
                <button type="button" onClick={csv} className="text-[13px] font-semibold text-accent">
                  CSV
                </button>
              </span>
            }
          />
          {list.length ? <ExpenseRows list={list} categoryOf={n.categoryOf} colorOf={n.colorOf} privateIds={n.privateIds} /> : <p className="bg-surface/30 border border-line-soft rounded-lg p-4 text-[14px] text-muted">Nothing here yet.</p>}
          <div className="mt-3 flex gap-2.5">
            <Link href="/finance/add" className="bg-accent hover:bg-accent-hover text-accent-ink flex h-[46px] flex-1 items-center justify-center rounded-md text-[15px] font-semibold">
              Add expense
            </Link>
            <Link href="/finance/scan" className="flex h-[46px] flex-1 items-center justify-center gap-1.5 rounded-pill bg-surface text-[15px] font-semibold text-accent">
              <CameraGlyph size={18} /> Scan receipt
            </Link>
          </div>
        </div>
      </div>
      {planOpen && <PlanSheet onClose={() => setPlanOpen(false)} />}
    </FinancePage>
  );
}

/** Edit the spending plan: a monthly amount per category, add or remove categories. */
function PlanSheet({ onClose }: { onClose: () => void }) {
  const { plan, actions } = useFinance();
  const [rows, setRows] = useState(plan.map((p) => ({ ...p, text: moneyText(p.monthly) })));
  const [newCat, setNewCat] = useState("");
  const total = rows.reduce((t, r) => t + (Number(parseMoney(r.text)) || 0), 0);
  function save() {
    for (const r of rows) {
      const v = parseMoney(r.text);
      const monthly = v === null || Number.isNaN(v) ? 0 : v;
      if (monthly !== r.monthly) actions.setPlanMonthly(r.id, monthly);
    }
    if (newCat.trim() && !rows.some((r) => r.category.toLowerCase() === newCat.trim().toLowerCase()))
      actions.addPlan({ category: newCat.trim(), monthly: 0, color: COLORS[rows.length % COLORS.length] });
    onClose();
  }
  return (
    <Sheet open onClose={onClose} title="Spending plan">
      <div className="flex flex-col gap-2 pt-2">
        <h2 className="text-center text-[17px] font-semibold">Spending plan · {cents(total)} a month</h2>
        {rows.map((r, i) => (
          <div key={r.id} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-pill" style={{ background: r.color }} />
            <span className="flex-1 text-[15px] font-semibold">{r.category}</span>
            <div className="w-36">
              <MoneyField label="A month" value={r.text} onChange={(v) => setRows(rows.map((x, n) => (n === i ? { ...x, text: v } : x)))} />
            </div>
            <button
              type="button"
              aria-label={`Remove ${r.category}`}
              onClick={async () => {
                if (!(await askConfirm({ title: `Remove ${r.category} from the plan?`, body: "Its expenses count as Other.", confirm: "Remove", danger: true }))) return;
                actions.deletePlan(r.id);
                setRows(rows.filter((x) => x.id !== r.id));
              }}
              className="flex size-9 items-center justify-center rounded-pill text-muted"
            >
              ×
            </button>
          </div>
        ))}
        <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="+ New category" aria-label="New category" className="rounded-lg bg-well px-3 py-2.5 text-[15px] outline-none placeholder:text-muted" />
        <button type="button" onClick={save} className="bg-accent hover:bg-accent-hover text-accent-ink mt-1 min-h-[50px] rounded-md text-[17px] font-semibold">
          Save
        </button>
      </div>
    </Sheet>
  );
}
