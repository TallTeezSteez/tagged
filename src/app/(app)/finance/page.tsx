"use client";

// Finance dashboard: our three accounts, this month at a glance,
// "Should be in Bills checking", Coming up, Saving for, this month's spending and latest receipts.
import { P1, NAME1, NAME2 } from "@/lib/people";
import Link from "next/link";
import { useState } from "react";
import { CameraGlyph } from "@/components/project/money";
import { DateBox } from "@/components/ios";
import { BillIcon, ExpenseRows, FinancePage, Heading, NumberSheet, PlanBar, Progress, StatCard, planNote, useReceiptUrls } from "@/components/finance/parts";
import { dayLabel, monthName, useFinanceNumbers } from "@/components/finance/use-numbers";
import { useFinance } from "@/lib/finance";
import { addDaysISO, billDates, cents, dollars, goalEach, goalReachOn, EVERY_LABEL, debtBill, debtPlanned, paidKey, paydaySplit, paydays, unpaidByHand } from "@/lib/finance-math";

export default function FinanceDashboard() {
  const n = useFinanceNumbers();
  const { actions, me, settings } = useFinance();
  const [balanceOpen, setBalanceOpen] = useState<"bills" | "spending" | null>(null);

  // Paid marks (hidden until the accounts_freezer_stores migration is applied): bills paid by
  // hand get a check to tap, and one that came due without a mark stays on top as late.
  const payments = n.fin.payments;
  const paidSet = new Set((payments ?? []).map((p) => paidKey(p.bill_id, p.due_on)));
  const late = payments ? unpaidByHand(n.fin.bills, payments, n.today) : [];
  const coming = [...late, ...billDates(n.fin.bills, n.today, addDaysISO(n.today, 45)).slice(0, 7)];
  // Our three joint accounts (2026-11-21): Bills, Spending and Savings.
  const accounts = settings.spending_balance !== undefined;
  const spendBalance = settings.spending_balance ?? null;
  const planLeft = Math.max(0, n.plan - n.spent);
  const saved = n.fin.savings.reduce((t, s) => t + s.balance, 0);
  const goals = n.fin.savings.filter((s) => s.kind === "goal");
  const receipts = n.expenses.filter((e) => !n.privateIds.has(e.id)).slice(0, 4);
  const receiptUrls = useReceiptUrls(receipts);
  const balance = settings.bills_balance;
  const extra = balance === null ? null : balance - n.countdown.needNow;
  const maxStep = Math.max(n.countdown.needNow, n.countdown.nextNeed, 1);
  const monthWord = monthName(n.month);
  // Next payday and what to move that day (2026-11-21): whoever is paid next, both when it's the same day.
  const upcoming = n.fin.people
    .flatMap((p) => paydays(p, n.today, addDaysISO(n.today, 14)).slice(0, 1).map((on) => ({ p, on })))
    .sort((a, b) => a.on.localeCompare(b.on));
  const payOn = upcoming[0]?.on ?? null;
  const paid = upcoming.filter((u) => u.on === payOn);
  const move = paid.map((u) => paydaySplit(n.fin, u.p)).reduce((t, x) => ({ spend: t.spend + x.toSpending, save: t.save + x.toSavings, left: t.left + x.toLeft }), { spend: 0, save: 0, left: 0 });
  const paidNames = paid.map((u) => (u.p.person === P1 ? NAME1 : NAME2)).join(" and ");
  // Cards and loans still being paid down (paid-in-full cards are just this month's spending).
  const owing = n.fin.debts.filter((d) => !d.paid_in_full);
  const owed = owing.reduce((t, d) => t + (d.balance ?? 0), 0);
  const plannedDebt = owing.reduce((t, d) => t + debtPlanned(d, n.fin.bills), 0);
  // A loan linked to its bill is already counted in Bills, so it isn't still to come out.
  const inBills = owing.filter((d) => debtBill(d, n.fin.bills)).reduce((t, d) => t + debtPlanned(d, n.fin.bills), 0);

  const gear = (
    <Link href="/finance/settings" aria-label="Finance settings" className="flex size-9 items-center justify-center rounded-pill bg-surface text-accent lg:hidden">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2.5v3M12 18.5v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2.5 12h3M18.5 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" />
      </svg>
    </Link>
  );

  return (
    <FinancePage
      title="Finance"
      back={{ href: "/projects", label: "Tagged" }}
      right={
        <>
          <span className="h-[34px] rounded-pill bg-surface px-3 text-[14px] leading-[34px] font-semibold">{monthWord}</span>
          <Link href="/finance/add" className="bg-accent hover:bg-accent-hover text-accent-ink hidden h-9 items-center rounded-md px-4 text-[14px] font-semibold lg:flex">
            + Add expense
          </Link>
          {gear}
        </>
      }
    >
      {accounts && (
        <>
          <div className="mt-3.5 px-1 text-[12px] font-semibold tracking-[0.6px] text-muted">OUR ACCOUNTS · CAPITAL ONE</div>
          <div className="mt-1.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:gap-3.5">
            <StatCard
              onClick={() => setBalanceOpen("bills")}
              label="Bills"
              right={<span className="text-[13px] font-semibold text-accent">{balance === null ? "Add" : "Update"}</span>}
              value={balance === null ? "Type it in" : cents(balance)}
              tone={extra === null ? undefined : extra >= 0 ? "green" : "red"}
              sub={
                extra === null
                  ? `Bills left this month need ${cents(n.countdown.needNow)}`
                  : `${extra >= 0 ? `${cents(extra)} more than` : `${cents(-extra)} short of`} what the bills left this month need${settings.bills_balance_at ? ` · ${dayLabel(settings.bills_balance_at.slice(0, 10))}` : ""}`
              }
            />
            <StatCard
              onClick={() => setBalanceOpen("spending")}
              label="Spending"
              right={<span className="text-[13px] font-semibold text-accent">{spendBalance === null ? "Add" : "Update"}</span>}
              value={spendBalance === null ? "Type it in" : cents(spendBalance)}
              sub={`Groceries, gas and day to day · ${dollars(planLeft)} of the plan left for ${monthWord}${settings.spending_balance_at ? ` · ${dayLabel(settings.spending_balance_at.slice(0, 10))}` : ""}`}
            />
            <StatCard
              href="/finance/savings"
              label="Savings"
              value={dollars(saved)}
              sub={`Emergency fund ${dollars(n.emergency?.balance ?? 0)}, ${n.covered.toFixed(1)} months of bills${(n.yearlyGoal?.balance ?? 0) > 0 ? ` · yearly bills ${dollars(n.yearlyGoal?.balance ?? 0)}` : ""}${goals.length ? ` · goals ${dollars(goals.reduce((t, g) => t + g.balance, 0))}` : ""}`}
            >
              <div className="mt-auto pt-2.5">
                <Progress fraction={n.goal ? (n.emergency?.balance ?? 0) / n.goal : 0} />
                <div className="mt-1 text-[12px] text-muted">Emergency goal {dollars(n.goal)}</div>
              </div>
            </StatCard>
          </div>
        </>
      )}

      {/* This month at a glance. The Emergency fund card only shows before the accounts row
          exists: the Savings account card above carries it after that. */}
      <div className="mt-2.5 grid grid-cols-2 gap-2.5 lg:mt-3.5 lg:gap-3.5 xl:grid-cols-4">
        <StatCard
          href="/finance/paychecks"
          label="Money in"
          value={dollars(n.moneyIn)}
          sub={`${n.checks} paychecks · ${dollars(n.moneyInSoFar)} in so far`}
        />
        <StatCard
          href="/finance/paychecks"
          label="Left over"
          value={dollars(n.leftOver)}
          tone={n.leftAfterCards < 0 ? "red" : "green"}
          sub={`For our personal accounts, after ${dollars(n.setAside)} for bills and spending${n.toSavings > 0 ? ` and ${dollars(n.toSavings)} to savings` : ""}${n.cardPay.total > 0 ? ` · ${dollars(n.leftAfterCards)} after ${dollars(n.cardPay.total)} of card and loan payments` : ""}`}
        />
        {!accounts && (
          <StatCard
            href="/finance/savings"
            className="col-span-2 xl:col-span-1"
            label="Emergency fund"
            value={dollars(n.emergency?.balance ?? 0)}
            right={<span className="text-[13px] text-muted lg:hidden">Goal {dollars(n.goal)}</span>}
            sub={`${n.covered.toFixed(1)} months of bills covered`}
          >
            <div className="mt-2.5">
              <Progress fraction={n.goal ? (n.emergency?.balance ?? 0) / n.goal : 0} />
            </div>
          </StatCard>
        )}
        {payOn && (
          <StatCard
            href="/finance/paychecks"
            className={owing.length > 0 ? "" : "col-span-2"}
            label="Next payday"
            value={payOn === n.today ? "Today" : dayLabel(payOn, { weekday: "short", month: "short", day: "numeric" })}
            sub={`${paidNames} · move ${dollars(move.spend)} to Spending${move.save > 0 ? ` and ${dollars(move.save)} to Savings` : ""}${move.left > 0 ? `, ${dollars(move.left)} is left over` : ""}; the rest stays in Bills`}
          />
        )}
        {owing.length > 0 && (
          <StatCard
            href="/finance/debts"
            className={payOn ? "" : "col-span-2"}
            label="Cards and loans"
            value={dollars(owed)}
            sub={`${owing.length} to pay down${plannedDebt > 0 ? ` · ${dollars(plannedDebt)} a month planned` : ""}${inBills > 0 ? `, ${dollars(inBills)} of it already in Bills` : ""}`}
          />
        )}
      </div>

      {/* Should be in Bills checking: what this month's bills still need, stepping down. */}
      <section className="mt-3 flex flex-wrap items-end gap-x-7 gap-y-3 rounded-lg bg-surface p-3.5 lg:p-5">
        <div className="min-w-0 flex-[1_1_280px]">
          <div className="flex items-baseline">
            <span className="flex-1 text-[13px] font-semibold text-muted lg:text-[14px]">Should be in Bills checking</span>
            <span className="text-[13px] text-muted">Today · {dayLabel(n.today)}</span>
          </div>
          <div className="mt-1 text-[32px] leading-10 font-semibold tabular-nums lg:text-[36px]">{cents(n.countdown.needNow)}</div>
          <p className="mt-0.5 text-[13px] leading-[18px] text-muted">
            Covers every bill left in {monthWord}, then starts over on {dayLabel(n.countdown.nextStart)}.
            {n.countdown.guessedDays > 0 && (
              <>
                {" "}
                <Link href="/finance/bills" className="font-semibold text-accent">
                  {n.countdown.guessedDays} bills have no due day
                </Link>
                , so they count at month end.
              </>
            )}
            {n.yearly.perMonth > 0 && ` Yearly bills build up here too (${dollars(n.yearly.perMonth)} a month), so some extra is normal.`}
          </p>
          {!accounts && <button
            type="button"
            onClick={() => setBalanceOpen("bills")}
            className={`mt-3 flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left ${extra === null ? "bg-well" : extra >= 0 ? "bg-ok-soft" : "bg-err-soft"}`}
          >
            <span className="flex-1 text-[14px] leading-[19px]">
              {balance === null ? (
                <span className="text-muted">Type in what&apos;s in Bills checking to compare</span>
              ) : (
                <>
                  In the account <b>{cents(balance)}</b> ·{" "}
                  <b className={extra! >= 0 ? "text-ok" : "text-err"}>{extra! >= 0 ? `${cents(extra!)} extra` : `${cents(-extra!)} short`}</b>
                  {settings.bills_balance_at && <span className="text-muted"> · {dayLabel(settings.bills_balance_at.slice(0, 10))}</span>}
                </>
              )}
            </span>
            <span className="text-[14px] font-semibold text-accent">Update ›</span>
          </button>}
        </div>
        <div className="flex h-[118px] min-w-0 flex-[2_1_300px] items-end gap-1 lg:h-[130px] lg:gap-2" aria-label="How it steps down this month">
          {[...n.countdown.steps, { on: n.countdown.nextStart, left: n.countdown.nextNeed }].map((s, i, all) => {
            const now = i === 0;
            const next = i === all.length - 1;
            const label = now ? "Today" : next ? dayLabel(s.on) : String(Number(s.on.slice(8)));
            return (
              <span key={`${s.on}-${i}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${dayLabel(s.on)}: ${cents(s.left)}`}>
                <span className="hidden text-[11px] font-semibold text-muted tabular-nums lg:block">{dollars(s.left)}</span>
                <span
                  className="w-full max-w-[34px] rounded-xs"
                  style={{
                    height: Math.max(3, (s.left / maxStep) * 84),
                    background: now ? "var(--accent)" : next ? "transparent" : "var(--accent-soft)",
                    border: next ? "1.5px dashed var(--muted)" : undefined,
                  }}
                />
                <span className={`text-[10px] whitespace-nowrap lg:text-[11px] ${now || next ? "font-semibold" : "font-semibold"} ${now ? "text-accent" : "text-muted"}`}>{label}</span>
              </span>
            );
          })}
        </div>
      </section>

      {/* Phone: coming up, saving for, then spending and receipts. Computer: spending and
          receipts on the left, coming up over saving for on the right. A wide monitor: all three
          side by side, so the whole page fits without scrolling. */}
      <div className="lg:mt-2 lg:grid lg:grid-cols-[13fr_10fr] lg:items-start lg:gap-x-6 2xl:grid-cols-3">
        <div className="min-w-0 lg:col-start-2 lg:row-start-1">
          <Heading title="Coming up" href="/finance/bills" link="All bills ›" />
          <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
            {coming.map((d) => {
              const paid = paidSet.has(paidKey(d.bill.id, d.on));
              const isLate = d.on < n.today && !paid;
              return (
                <div key={`${d.bill.id}-${d.on}`} className="flex items-center gap-3 px-3.5 py-[9px]">
                  <Link href={`/finance/bills?b=${d.bill.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <DateBox iso={d.on} tone={d.on <= addDaysISO(n.today, 2) ? "today" : "plain"} />
                    <BillIcon name={d.bill.name} category={d.bill.category} link={d.bill.link} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[16px] font-semibold ${paid ? "text-muted line-through" : ""}`}>{d.bill.name}</span>
                      <span className={`block text-[13px] ${isLate ? "font-semibold text-err" : d.bill.autopay || paid ? "text-muted" : "font-semibold text-warn"}`}>
                        {isLate ? "Late · pay by hand" : paid ? "Paid" : d.bill.autopay ? "Autopay" : "Pay by hand"} · {d.bill.account === "bills" ? "Bills" : "Spending"}
                        {d.guessed ? " · no due day yet" : ""}
                      </span>
                    </span>
                    <span className="text-[16px] font-semibold tabular-nums">{cents(d.bill.amount)}</span>
                  </Link>
                  {d.bill.autopay ? (
                    <span aria-label="Autopay on" className="flex size-6 shrink-0 items-center justify-center rounded-pill bg-ok-soft text-ok">
                      <Check />
                    </span>
                  ) : payments && !d.guessed ? (
                    <button
                      type="button"
                      onClick={() => actions.setPaid(d.bill.id, d.on, !paid, me)}
                      aria-pressed={paid}
                      aria-label={paid ? `${d.bill.name} is paid. Mark as not paid` : `Mark ${d.bill.name} paid`}
                      title={paid ? "Paid. Click to undo" : "Mark paid"}
                      className={`flex size-7 shrink-0 items-center justify-center rounded-pill ${paid ? "bg-ok text-accent-ink" : `border-[1.6px] ${isLate ? "border-err" : "border-warn"}`}`}
                    >
                      {paid && <Check />}
                    </button>
                  ) : (
                    <span aria-label="Pay by hand" className="size-6 shrink-0 rounded-pill border-[1.6px] border-warn" />
                  )}
                </div>
              );
            })}
            {!coming.length && <p className="px-3.5 py-3 text-[14px] text-muted">Nothing due in the next 45 days.</p>}
          </section>
        </div>

        <div className="min-w-0 lg:col-start-2 lg:row-start-2 2xl:col-start-3 2xl:row-start-1">
          {goals.length > 0 && (
            <>
              <Heading title="Saving for" href="/finance/savings" link="Savings ›" />
              <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
                {goals.map((g) => {
                  const on = goalReachOn(g, n.today);
                  const each = goalEach(g);
                  return (
                    <Link key={g.id} href="/finance/savings" className="block px-3.5 py-2.5">
                      <div className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">{g.name}</span>
                        <span className="text-[14px] text-muted tabular-nums">
                          <b className="text-ink">{dollars(g.balance)}</b>
                          {g.target ? ` of ${dollars(g.target)}` : ""}
                        </span>
                      </div>
                      {g.target ? (
                        <div className="mt-1.5">
                          <Progress fraction={g.balance / g.target} height={6} />
                        </div>
                      ) : null}
                      <div className="mt-1 text-[12px] text-muted">
                        {each > 0 ? `${dollars(each)} ${EVERY_LABEL[g.contrib_every ?? "month"]}` : "Nothing going in yet"}
                        {g.target && on ? (on === n.today ? " · goal reached" : ` · there by ${dayLabel(on, { month: "short", year: "numeric" })}`) : ""}
                      </div>
                    </Link>
                  );
                })}
              </section>
            </>
          )}
        </div>

        <div className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1 2xl:row-span-1">
          <Heading title={`${monthWord}'s spending`} href="/finance/spending" link="See all ›" />
          <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden px-3.5">
            {n.spending.map((r) => {
              const note = planNote(r.plan, r.actual);
              return (
                <Link key={r.category} href={`/finance/spending?c=${encodeURIComponent(r.category)}`} className="block py-2.5">
                  <div className="flex items-baseline gap-2">
                    <span className="flex-1 text-[15px] font-semibold">{r.category}</span>
                    <span className="text-[14px] text-muted tabular-nums">
                      <b className={note.over ? "text-err" : "text-ink"}>{dollars(r.actual)}</b> of {r.plan ? dollars(r.plan) : "no plan"}
                    </span>
                  </div>
                  <div className="mt-1.5">
                    <PlanBar plan={r.plan} actual={r.actual} />
                  </div>
                  <div className={`mt-1 text-[12px] ${note.over ? "font-semibold text-err" : "text-muted"}`}>{note.text}</div>
                </Link>
              );
            })}
            {!n.spending.length && <p className="py-3 text-[14px] text-muted">Nothing spent yet this month.</p>}
          </section>

          <Heading
            title="Latest receipts"
            right={
              <Link href="/finance/scan" className="bg-accent hover:bg-accent-hover text-accent-ink flex h-[34px] items-center gap-1.5 rounded-md px-3.5 text-[14px] font-semibold">
                <CameraGlyph size={16} /> Scan
              </Link>
            }
          />
          {receipts.length ? (
            <>
              {/* Rows on a phone and in the narrow column of the three-across layout; picture tiles between. */}
              <div className="lg:hidden 2xl:block">
                <ExpenseRows list={receipts} categoryOf={n.categoryOf} colorOf={n.colorOf} />
              </div>
              <div className="hidden grid-cols-2 gap-3 lg:grid xl:grid-cols-4 2xl:hidden">
                {receipts.map((e) => (
                  <Link key={e.id} href={`/finance/receipt/${e.id}`} className="bg-surface/30 border border-line-soft rounded-lg block p-3">
                    <span className="block h-24 overflow-hidden rounded-sm bg-well">
                      {e.receipt_path && receiptUrls[e.receipt_path] && (
                        // eslint-disable-next-line @next/next/no-img-element -- private, signed URLs
                        <img loading="lazy" decoding="async" src={receiptUrls[e.receipt_path]} alt="" className="size-full object-cover" />
                      )}
                    </span>
                    <span className="mt-2 block truncate text-[15px] font-semibold">{e.store || n.categoryOf(e)}</span>
                    <span className="flex items-baseline gap-1.5">
                      <span className="flex-1 truncate text-[12px] text-muted">{dayLabel(e.spent_on)} · {n.categoryOf(e)}</span>
                      <span className="text-[15px] font-semibold tabular-nums">{dollars(e.amount)}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </>
          ) : (
            <p className="bg-surface/30 border border-line-soft rounded-lg p-4 text-[14px] text-muted">No receipts yet. Scan one to start.</p>
          )}
        </div>
      </div>

      {balanceOpen && (
        <NumberSheet
          key={balanceOpen}
          title={balanceOpen === "bills" ? "Bills checking balance" : "Spending balance"}
          label={balanceOpen === "bills" ? "In Bills checking now" : "In Spending now"}
          start={balanceOpen === "bills" ? settings.bills_balance : spendBalance}
          hint="Type it in from the Capital One app."
          onSave={(v) => (balanceOpen === "bills" ? actions.setBillsBalance(v, me) : actions.setSpendingBalance(v, me))}
          onClose={() => setBalanceOpen(null)}
        />
      )}
    </FinancePage>
  );
}

function Check() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}
