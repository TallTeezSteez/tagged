"use client";

// Cards & Debts: balance, rate, minimum, planned payment and
// due day. Anything at 8% or more is a pay-down priority. Cards paid in full every month aren't.
// Card payments never count as spending (what was bought already counts by category).
import { P1, P2, NAME1, NAME2, INITIAL1, INITIAL2 } from "@/lib/people";
import Link from "next/link";
import { useState } from "react";
import { ChangedNote, LastChanged } from "@/components/changed-note";
import { IosSegmented } from "@/components/ios";
import { Sheet } from "@/components/sheet";
import { Switch } from "@/components/switch";
import { BillIcon, FinancePage, GroupLabel, MoneyField, StatCard, billDomain, moneyText, parseMoney } from "@/components/finance/parts";
import { dayLabel, useFinanceNumbers } from "@/components/finance/use-numbers";
import { useFinance } from "@/lib/finance";
import { HIGH_APR, billMonthly, cents, debtBill, debtDueDay, debtPlanned, dollars, ordinal, type FinDebt, type FinWho } from "@/lib/finance-math";
import { askConfirm } from "@/lib/notice";

type Group = "high" | "watch" | "low" | "rate" | "full";

function groupOf(d: FinDebt, today: string): Group {
  if (d.paid_in_full) return "full";
  if (d.promo_until && d.promo_until >= today) return "watch";
  if (d.apr === null) return "rate";
  return d.apr >= HIGH_APR ? "high" : "low";
}

const GROUPS: { key: Group; label: string; hint: string; tone: string }[] = [
  { key: "high", label: "PAY DOWN FIRST", hint: `${HIGH_APR}% interest or more. Extra money goes here, highest rate first.`, tone: "text-err" },
  { key: "watch", label: "WATCH", hint: "0% now, a high rate later.", tone: "text-warn" },
  { key: "low", label: `UNDER ${HIGH_APR}%`, hint: "Pay the plan amount. No rush.", tone: "text-muted" },
  { key: "rate", label: "NEEDS A RATE", hint: "Add the interest rate so it lands in the right group.", tone: "text-warn" },
  { key: "full", label: "PAID IN FULL EACH MONTH", hint: "No interest, so not a pay-down target.", tone: "text-ok" },
];

const WHOSE: Record<FinWho, string> = { [P1]: NAME1, [P2]: NAME2, both: "Shared" };

export default function DebtsPage() {
  const n = useFinanceNumbers();
  const [open, setOpen] = useState<FinDebt | "new" | null>(null);
  const debts = n.fin.debts;
  const owed = debts.reduce((t, d) => t + (d.balance ?? 0), 0);
  const bills = n.fin.bills;
  const planned = debts.filter((d) => !d.paid_in_full).reduce((t, d) => t + debtPlanned(d, bills), 0);
  // Loans linked to their bill: that part of the plan is already counted in Bills.
  const inBills = debts.filter((d) => !d.paid_in_full && debtBill(d, bills)).reduce((t, d) => t + debtPlanned(d, bills), 0);
  const minimum = debts.filter((d) => !d.paid_in_full).reduce((t, d) => t + (d.minimum ?? 0), 0);
  const high = debts.filter((d) => groupOf(d, n.today) === "high");
  const highOwed = high.reduce((t, d) => t + (d.balance ?? 0), 0);
  const cards = debts.filter((d) => d.kind === "card");
  const loans = debts.filter((d) => d.kind === "loan");
  const [tab, setTab] = useState<FinDebt["kind"]>("card");

  const rateChip = (d: FinDebt, g: Group) => {
    const text = g === "full" ? "Paid in full" : g === "rate" ? "Add rate" : g === "watch" ? `${d.apr ?? 0}% now` : `${d.apr}%`;
    const cls =
      g === "high" ? "bg-err-soft text-err" : g === "watch" || g === "rate" ? "bg-warn-soft text-warn" : g === "full" ? "bg-ok-soft text-ok" : "bg-well text-muted";
    return <span className={`rounded-pill px-2 py-0.5 text-[12px] font-semibold ${cls}`}>{text}</span>;
  };
  const note = (d: FinDebt, g: Group) => {
    if (g === "watch" && d.promo_until) {
      const months = Math.max(1, Math.ceil((new Date(`${d.promo_until}T12:00:00`).getTime() - new Date(`${n.today}T12:00:00`).getTime()) / (30.4 * 86400000)));
      const per = d.balance ? Math.ceil((d.balance / months) * 100) / 100 : 0;
      const onTrack = debtPlanned(d, bills) >= per;
      return { text: `Promo ends ${dayLabel(d.promo_until, { month: "short", year: "numeric" })}${d.apr_after ? `, then ${d.apr_after}%` : ""} · ${onTrack ? "on track to pay it off first" : `pay ${cents(per)}/mo to finish in time`}`, tone: onTrack ? "text-ok" : "text-warn" };
    }
    if (g === "high" && d.balance && debtPlanned(d, bills) > 0) {
      const months = Math.ceil(d.balance / debtPlanned(d, bills));
      return { text: `About ${months} month${months === 1 ? "" : "s"} to pay off at this plan`, tone: "text-muted" };
    }
    return null;
  };

  return (
    <FinancePage
      title="Cards & Debts"
      right={
        <button type="button" onClick={() => setOpen("new")} className="bg-accent hover:bg-accent-hover text-accent-ink h-9 rounded-md px-3.5 text-[14px] font-semibold">
          + <span className="hidden lg:inline">Add card or loan</span>
        </button>
      }
    >
      <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-3 lg:gap-3.5">
        <StatCard label="Owed in all" value={dollars(owed)} sub={`Cards ${dollars(cards.reduce((t, d) => t + (d.balance ?? 0), 0))} · Loans ${dollars(loans.reduce((t, d) => t + (d.balance ?? 0), 0))}`} />
        <StatCard label="Planned a month" value={dollars(planned)} sub={[minimum !== planned ? `${dollars(minimum)} minimum` : "", inBills > 0 ? `${dollars(inBills)} in Bills` : "", n.cardPay.total > 0 ? `${dollars(n.cardPay.total)} from Left over` : ""].filter(Boolean).join(" · ") || "Nothing planned yet"} />
        <StatCard className="col-span-2 lg:col-span-1" label={`Over ${HIGH_APR}% interest`} value={dollars(highOwed)} tone={highOwed ? "red" : undefined} sub={high.length ? high.map((d) => d.name).join(", ") : "Nothing over 8%"} />
      </div>

      {/* Who pays what: each of us pays our own cards and loans and our
          share of the shared ones, out of our Left over on Paychecks (not out of Bills). */}
      {n.cardPay.total > 0 && (
        <section className="mt-3.5 rounded-lg bg-surface px-4 py-3.5">
          <div className="text-[12px] font-semibold tracking-[0.6px] text-muted uppercase">Who pays each month</div>
          <div className="mt-2 grid grid-cols-2 gap-3">
            {([P1, P2] as const).map((who) => {
              const mine = n.cardPay.rows.filter((r) => r.debt.who === who);
              const shared = n.cardPay.rows.filter((r) => r.debt.who === "both");
              const own = mine.reduce((t, r) => t + r.monthly, 0);
              const part = shared.reduce((t, r) => t + r[who], 0);
              return (
                <div key={who}>
                  <div className="text-[13px] text-muted">{who === P1 ? NAME1 : NAME2}</div>
                  <div className="text-[20px] font-semibold tabular-nums lg:text-[24px]">{cents(n.cardPay[who])}</div>
                  <div className="text-[13px] leading-[18px] text-muted tabular-nums">
                    {cents(own)} their own
                    {part > 0 ? ` · ${cents(part)} of the shared ones` : ""}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-[13px] leading-[18px] text-muted">
            The planned payment, or the minimum when there&apos;s no plan. Shared ones split {Math.round(n.people.share * 100)} / {100 - Math.round(n.people.share * 100)} like shared bills. These come out of each person&apos;s Left over on Paychecks, not out of Bills. Not counted: cards paid in full each month and anything already in Bills.
            {n.cardPay.missing.length > 0 ? ` No payment typed in yet: ${n.cardPay.missing.map((d) => d.name).join(", ")}.` : ""}
          </p>
        </section>
      )}

      {/* Cards and loans apart: side by side on a computer, a switch on a phone. */}
      <IosSegmented
        className="mt-3.5 lg:hidden"
        label="Cards or loans"
        value={tab}
        onChange={setTab}
        options={[
          ["card", `Cards · ${cards.length}`],
          ["loan", `Loans · ${loans.length}`],
        ]}
      />
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6">
        {(["card", "loan"] as const).map((k) => {
          const items = k === "card" ? cards : loans;
          return (
            <div key={k} className={tab === k ? "" : "hidden lg:block"}>
              <div className="mt-4 hidden items-baseline justify-between px-1.5 lg:flex">
                <h2 className="text-[22px] font-semibold">{k === "card" ? "Cards" : "Loans"}</h2>
                <span className="text-[15px] font-semibold text-muted tabular-nums">{dollars(items.reduce((t, d) => t + (d.balance ?? 0), 0))} owed</span>
              </div>
              {!items.length && <p className="bg-surface/30 border border-line-soft rounded-lg mt-3 p-5 text-center text-muted">No {k === "card" ? "cards" : "loans"} yet.</p>}
            {GROUPS.map((g) => {
              const list = items.filter((d) => groupOf(d, n.today) === g.key).sort((a, b) => (b.apr ?? 0) - (a.apr ?? 0));
              if (!list.length) return null;
              return (
                <div key={g.key}>
                  <GroupLabel label={g.label} tone={g.tone} />
                  <p className="-mt-1 px-1.5 pb-2 text-[13px] text-muted">{g.hint}</p>
                  <section className={`bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden ${g.key === "high" ? "ring-[1.5px] ring-err-soft" : ""}`}>
                    {list.map((d) => {
                      const nt = note(d, g.key);
                      return (
                        <button key={d.id} type="button" onClick={() => setOpen(d)} className="flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2 text-left">
                          {billDomain(d.name) ? (
                            <BillIcon name={d.name} category="Loans" size={32} />
                          ) : (
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-md" style={{ background: d.kind === "card" ? "var(--subtle)" : "var(--flamingo)" }} aria-hidden>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-ink)" strokeWidth="2.2" strokeLinejoin="round">
                                {d.kind === "card" ? <path d="M3 6h18v12H3zM3 10h18" /> : <path d="M4 10l8-5 8 5M6 10v8M10 10v8M14 10v8M18 10v8M4 20h16" />}
                              </svg>
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[16px] font-semibold">{d.name}</span>
                            <span className="block truncate text-[13px] text-muted">
                              {WHOSE[d.who]} ·{" "}
                              {(debtBill(d, bills)
                                ? [`In Bills · ${cents(debtPlanned(d, bills))} a month`, debtDueDay(d, bills) ? `due ${ordinal(debtDueDay(d, bills)!)}` : ""]
                                : [
                                    d.paid_in_full ? "Full balance each month" : d.minimum !== null ? `Min ${cents(d.minimum)}` : "",
                                    !d.paid_in_full && d.planned !== null ? `Plan ${cents(d.planned)}` : "",
                                    d.due_day ? `due ${ordinal(d.due_day)}` : "",
                                  ]
                              )
                                .filter(Boolean)
                                .join(" · ") || "Add the details"}
                            </span>
                            {nt && <span className={`block text-[12px] font-semibold ${nt.tone}`}>{nt.text}</span>}
                          </span>
                          <span className="flex flex-col items-end gap-1">
                            <span className="text-[16px] font-semibold tabular-nums">{d.balance === null ? <span className="text-[13px] font-semibold text-warn">Add balance</span> : dollars(d.balance)}</span>
                            {rateChip(d, g.key)}
                          </span>
                        </button>
                      );
                    })}
                  </section>
                </div>
              );
            })}
            </div>
          );
        })}
      </div>
      <p className="px-1.5 pt-3 text-[13px] leading-[18px] text-muted">Card payments never count as spending. What you bought is already counted once, by category. The mortgage lives in Bills. No full card or account numbers here.</p>
      {open && <DebtSheet debt={open === "new" ? null : open} onClose={() => setOpen(null)} />}
    </FinancePage>
  );
}

function DebtSheet({ debt, onClose }: { debt: FinDebt | null; onClose: () => void }) {
  const { actions, debts, bills } = useFinance();
  // `debt` is the card or loan as it was when this opened; the live one may have been changed
  // (or deleted) on the other device since. Saving sends only the fields changed here.
  const live = debt ? (debts.find((d) => d.id === debt.id) ?? null) : null;
  const changed = !!debt && !!live && JSON.stringify(live) !== JSON.stringify(debt);
  const [name, setName] = useState(debt?.name ?? "");
  const [kind, setKind] = useState<FinDebt["kind"]>(debt?.kind ?? "card");
  const [who, setWho] = useState<FinWho>(debt?.who ?? "both");
  const [balance, setBalance] = useState(moneyText(debt?.balance));
  const [apr, setApr] = useState(moneyText(debt?.apr));
  const [promo, setPromo] = useState(debt?.promo_until ?? "");
  const [after, setAfter] = useState(moneyText(debt?.apr_after));
  const [min, setMin] = useState(moneyText(debt?.minimum));
  const [plan, setPlan] = useState(moneyText(debt?.planned));
  const [due, setDue] = useState(debt?.due_day ? String(debt.due_day) : "");
  const [full, setFull] = useState(debt?.paid_in_full ?? false);
  const [notes, setNotes] = useState(debt?.notes ?? "");
  // The bill that pays it (the loan_bill_link migration): its payment and due day then come
  // from that bill, so they're typed in one place only.
  const linkReady = debts.some((d) => d.bill_id !== undefined);
  const [billId, setBillId] = useState(debt?.bill_id ?? "");
  const bill = bills.find((b) => b.id === billId) ?? null;
  const num = (t: string) => {
    const v = parseMoney(t);
    return v === null || Number.isNaN(v) ? null : v;
  };
  function save() {
    if (!name.trim()) return;
    const day = due ? Number(due) : null;
    actions.saveDebt(
      {
        name: name.trim(),
        kind,
        who,
        balance: num(balance),
        apr: num(apr),
        promo_until: promo || null,
        apr_after: num(after),
        minimum: num(min),
        planned: num(plan),
        due_day: day && day >= 1 && day <= 31 ? day : null,
        paid_in_full: full,
        notes: notes.trim(),
        ...(linkReady ? { bill_id: bill ? bill.id : null } : {}),
      },
      debt,
    );
    onClose();
  }
  return (
    <Sheet open onClose={onClose} title={debt ? debt.name : "New card or loan"}>
      <div className="flex flex-col gap-2.5 pt-2">
        <h2 className="text-center text-[17px] font-semibold">{debt ? "Card or loan" : "New card or loan"}</h2>
        {changed && <ChangedNote what="card or loan" />}
        <LastChanged at={debt?.updated_at} by={debt?.updated_by} />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, like Apple Card" aria-label="Name" className="w-full rounded-lg bg-well px-3 py-2.5 text-[17px] font-semibold outline-none placeholder:font-normal placeholder:text-muted" />
        <div className="grid grid-cols-2 gap-2">
          <IosSegmented label="Kind" value={kind} onChange={setKind} options={[["card", "Card"], ["loan", "Loan"]]} />
          <IosSegmented label="Whose" value={who} onChange={setWho} options={[[P1, INITIAL1], [P2, INITIAL2], ["both", "Both"]]} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <MoneyField label="Balance" value={balance} onChange={setBalance} />
          <MoneyField label="Interest rate %" value={apr} onChange={setApr} prefix="" />
          {!bill && (
            <>
              <MoneyField label="Minimum" value={min} onChange={setMin} />
              <MoneyField label="Planned payment" value={plan} onChange={setPlan} />
              <MoneyField label="Due day" value={due} onChange={(v) => setDue(v.replace(/\D/g, "").slice(0, 2))} prefix="" inputMode="numeric" placeholder="like 17" />
            </>
          )}
          <label className="block rounded-lg bg-well px-3 py-2">
            <span className="block text-[11px] font-semibold tracking-[0.5px] text-muted uppercase">0% promo ends</span>
            <input type="date" value={promo} onChange={(e) => setPromo(e.target.value)} className="w-full bare bg-transparent text-[15px] font-semibold outline-none" />
          </label>
        </div>
        {promo && <MoneyField label="Rate after the promo %" value={after} onChange={setAfter} prefix="" />}
        {linkReady && (
          <div className="rounded-lg bg-well px-3 py-2">
            <label className="block">
              <span className="block text-[11px] font-semibold tracking-[0.5px] text-muted uppercase">Paid by this bill</span>
              <select value={billId} onChange={(e) => setBillId(e.target.value)} aria-label="Paid by this bill" className="bare w-full bg-transparent text-[15px] font-semibold outline-none">
                <option value="">None. Its payment is typed in here</option>
                {[...bills]
                  .filter((b) => b.active || b.id === billId)
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} · {cents(billMonthly(b))} a month
                    </option>
                  ))}
              </select>
            </label>
            {bill && (
              <p className="pt-1 text-[13px] text-muted">
                The payment ({cents(billMonthly(bill))} a month{bill.due_day ? `, due the ${ordinal(bill.due_day)}` : ""}) comes from the bill, so it&apos;s only counted once.{" "}
                <Link href={`/finance/bills?b=${bill.id}`} className="font-semibold text-accent">
                  Open the bill ›
                </Link>
              </p>
            )}
          </div>
        )}
        <div className="flex min-h-12 items-center rounded-lg bg-well px-3">
          <span className="flex-1 text-[15px] font-semibold">Paid in full every month</span>
          <Switch on={full} onChange={setFull} label="Paid in full every month" />
        </div>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (no card numbers)" rows={2} aria-label="Notes" className="w-full rounded-lg bg-well px-3 py-2.5 text-[15px] outline-none placeholder:text-muted" />
        <div className="flex gap-2">
          <button type="button" onClick={save} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-12 flex-1 rounded-md text-[16px] font-semibold">
            {debt ? "Save" : "Add"}
          </button>
          {debt && (
            <button
              type="button"
              onClick={async () => {
                if (!(await askConfirm({ title: `Delete "${debt.name}"?`, confirm: "Delete", danger: true }))) return;
                actions.deleteDebt(debt.id);
                onClose();
              }}
              className="min-h-12 rounded-pill bg-err-soft px-5 text-[15px] font-semibold text-err"
            >
              Delete
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
