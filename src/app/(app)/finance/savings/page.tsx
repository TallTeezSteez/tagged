"use client";

// Savings: the emergency fund (3 or 6 months of bills), the
// yearly bills set-aside, and other goals. Balances are typed in from the Capital One app.
import { NAME1, NAME2, P1, P2 } from "@/lib/people";
import { useState } from "react";
import { IosSegmented } from "@/components/ios";
import { Sheet } from "@/components/sheet";
import { FinancePage, GroupLabel, MoneyField, NumberSheet, Progress, moneyText, parseMoney } from "@/components/finance/parts";
import { dayLabel, monthName, useFinanceNumbers } from "@/components/finance/use-numbers";
import { useFinance } from "@/lib/finance";
import { EVERY_LABEL, addDaysISO, billDates, cents, dollars, emergencyGoal, frequencyLabel, goalEach, goalMonthly, goalReachOn, reachBy, type FinSavings, type GoalEvery } from "@/lib/finance-math";
import { askConfirm } from "@/lib/notice";

export default function SavingsPage() {
  const n = useFinanceNumbers();
  const fin = useFinance();
  const [balanceFor, setBalanceFor] = useState<FinSavings | null>(null);
  const [goalOpen, setGoalOpen] = useState<FinSavings | "new" | null>(null);
  const [addTo, setAddTo] = useState<FinSavings | null>(null);
  const [putIn, setPutIn] = useState<FinSavings | null>(null);

  const em = n.emergency;
  const bal = em?.balance ?? 0;
  const goal3 = emergencyGoal(fin, 3);
  const goal6 = emergencyGoal(fin, 6);
  const by3 = reachBy(bal, goal3, n.emergencyMonth, n.today);
  const by6 = reachBy(bal, goal6, n.emergencyMonth, n.today);
  const lastEntry = fin.log.find((l) => l.savings_id === em?.id);
  const history = fin.log.filter((l) => l.savings_id === em?.id).slice(0, 6);
  const yearly = n.yearlyGoal;
  const yBal = yearly?.balance ?? 0;
  const upcomingYearly = billDates(n.yearly.list, n.today, addDaysISO(n.today, 366));
  const noDate = n.yearly.list.filter((b) => !b.next_due);
  const nextFive = upcomingYearly.slice(0, 5);
  const dueSoon = upcomingYearly.filter((d) => d.on <= addDaysISO(n.today, 150)).reduce((t, d) => t + d.bill.amount, 0);
  const goals = fin.savings.filter((s) => s.kind === "goal");
  // What each of us puts in and Add money: from the accounts_freezer_stores migration.
  const contribReady = fin.savings.some((s) => s.contrib_every !== undefined);
  const monthText = (iso: string | null) => (iso ? `by ${monthName(iso.slice(0, 7), { month: "long", year: "numeric" })}` : n.emergencyMonth > 0 ? "not at this pace" : "nothing going in yet");

  return (
    <FinancePage
      title="Savings"
      right={
        em && (
          <button type="button" onClick={() => setBalanceFor(em)} className="bg-accent hover:bg-accent-hover text-accent-ink hidden h-9 rounded-md px-4 text-[14px] font-semibold lg:block">
            Update balance
          </button>
        )
      }
    >
      <div className="lg:flex lg:items-start lg:gap-5">
        <section className="mt-3 rounded-lg bg-surface p-4 lg:flex-[3_1_0] lg:p-6">
          <div className="text-[13px] font-semibold tracking-[0.6px] text-accent">EMERGENCY FUND</div>
          <div className="text-[13px] text-muted">Capital One Performance Savings{lastEntry ? ` · typed in ${dayLabel(lastEntry.noted_at.slice(0, 10))}` : ""}</div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-3.5">
            <span className="text-[40px] font-semibold tabular-nums lg:text-[48px]">{dollars(bal)}</span>
            <span className="text-[17px] font-semibold lg:text-[20px]">{n.covered.toFixed(1)} months of bills covered</span>
          </div>
          <div className="mt-3">
            <Progress fraction={n.goal ? bal / n.goal : 0} height={10} />
          </div>
          <div className="mt-1.5 flex justify-between text-[13px] text-muted">
            <span>{n.goal > bal ? `${dollars(n.goal - bal)} to go` : "Goal reached"}</span>
            <span>Goal {dollars(n.goal)}</span>
          </div>
          <div className="mt-4 text-[12px] font-semibold tracking-[0.6px] text-muted">GOAL</div>
          <IosSegmented
            className="mt-1.5 lg:max-w-[360px]"
            label="Emergency fund goal"
            value={String(fin.settings.emergency_months) as "3" | "6"}
            onChange={(v) => fin.actions.updateSettings({ emergency_months: Number(v) })}
            options={[
              ["3", `3 months · ${dollars(goal3)}`],
              ["6", `6 months · ${dollars(goal6)}`],
            ]}
          />
          <p className="mt-2 text-[13px] leading-[18px] text-muted">Worked out from your bills: {dollars(n.monthBills)} a month. Add or turn off a bill and the goal moves with it.</p>
        </section>

        <div className="lg:flex-[2_1_0]">
          <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft mt-2.5 overflow-hidden lg:mt-3">
            <div className="flex min-h-[50px] items-center px-3.5">
              <span className="flex-1 text-[15px] text-muted">Planned each month</span>
              <span className="text-[16px] font-semibold tabular-nums">{dollars(n.emergencyMonth)}</span>
              {contribReady && em && (
                <button type="button" onClick={() => setPutIn(em)} className="ml-2.5 h-[30px] rounded-pill bg-well px-3 text-[13px] font-semibold text-accent">
                  {goalEach(em) > 0 ? "Change" : "Set"}
                </button>
              )}
            </div>
            <div className="flex min-h-[50px] items-center px-3.5">
              <span className="flex-1 text-[15px] text-muted">3 months covered</span>
              <span className={`text-[16px] font-semibold ${by3 ? "text-ok" : "text-muted"}`}>{monthText(by3)}</span>
            </div>
            <div className="flex min-h-[50px] items-center px-3.5">
              <span className="flex-1 text-[15px] text-muted">6 months covered</span>
              <span className={`text-[16px] font-semibold ${by6 ? "" : "text-muted"}`}>{monthText(by6)}</span>
            </div>
          </section>
          <p className="px-1.5 pt-1.5 text-[13px] leading-[18px] text-muted">
            {!contribReady || !em ? (
              <>
                The Savings part of each paycheck, minus {dollars(n.yearly.perMonth)} for yearly bills{n.goalsMonth > 0 ? ` and ${dollars(n.goalsMonth)} for your goals` : ""}.
              </>
            ) : goalEach(em) > 0 ? (
              <>
                {(em.contrib_one ?? 0) > 0 && <>{NAME1} {dollars(em.contrib_one ?? 0)}</>}
                {(em.contrib_one ?? 0) > 0 && (em.contrib_two ?? 0) > 0 && " + "}
                {(em.contrib_two ?? 0) > 0 && <>{NAME2} {dollars(em.contrib_two ?? 0)}</>} {EVERY_LABEL[em.contrib_every ?? "month"]}. It&apos;s part of Moves to Savings on each of your paychecks.
              </>
            ) : (
              <>Nothing is going in yet. Press Set and type what each of you puts in. It becomes part of Moves to Savings on Paychecks.</>
            )}
          </p>
          {em && (
            <button type="button" onClick={() => setBalanceFor(em)} className="bg-accent hover:bg-accent-hover text-accent-ink mt-3.5 h-12 w-full rounded-md text-[16px] font-semibold lg:hidden">
              Update balance
            </button>
          )}
          {history.length > 0 && (
            <>
              <GroupLabel label="BALANCE HISTORY" />
              <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
                {history.map((h, i) => {
                  const prev = history[i + 1];
                  const change = prev ? h.balance - prev.balance : null;
                  return (
                    <div key={h.id} className="flex min-h-12 items-center gap-3 px-3.5">
                      <span className="w-16 text-[14px] text-muted">{dayLabel(h.noted_at.slice(0, 10))}</span>
                      <span className="flex-1 text-[16px] font-semibold tabular-nums">{dollars(h.balance)}</span>
                      {change !== null && <span className={`text-[14px] font-semibold ${change >= 0 ? "text-ok" : "text-err"}`}>{change >= 0 ? "+" : "-"}{dollars(Math.abs(change)).replace("-", "")}</span>}
                    </div>
                  );
                })}
              </section>
            </>
          )}
        </div>
      </div>

      {yearly && (
        <>
          {/* Yearly bills stay in Bills checking: each paycheck's Stays in
              Bills already holds their monthly amount, so nothing moves to Savings for them. The
              typed-in balance only shows if one was ever saved here. */}
          <GroupLabel label="YEARLY BILLS · KEPT IN BILLS CHECKING" tone="text-accent" right={<span className="text-[13px] font-semibold text-muted">{dollars(n.yearly.perMonth)} a month</span>} />
          <div className="lg:flex lg:items-start lg:gap-5">
            <section className="rounded-lg bg-surface px-4 py-3.5 lg:flex-[2_1_0] lg:p-5">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[28px] font-semibold tabular-nums">{dollars(n.yearly.perMonth)}</span>
                <span className="flex-1 text-[15px] text-muted">a month builds up in Bills checking</span>
              </div>
              <p className="mt-1 text-[13px] leading-[18px] text-muted">
                Your once- and twice-a-year bills add up to {dollars(n.yearly.perYear)} a year. That&apos;s {dollars(n.yearly.perMonth)} a month, and it&apos;s already inside Stays in Bills on each paycheck. The money waits in Bills checking until each one comes due, so nothing moves to Savings for them and there&apos;s nothing extra to do.
              </p>
              {yBal > 0 && (
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-[16px] font-semibold tabular-nums">{dollars(yBal)}</span>
                  <span className="flex-1 text-[14px] text-muted">also set aside in Savings</span>
                  <button type="button" onClick={() => setBalanceFor(yearly)} className="text-[14px] font-semibold text-accent">
                    Update
                  </button>
                </div>
              )}
              {dueSoon > 0 && (
                <div className="mt-3 text-[13px] text-muted">
                  <b className="font-semibold text-ink">{dollars(dueSoon)}</b> of them come due in the next 5 months.
                </div>
              )}
            </section>
            <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft mt-2.5 overflow-hidden lg:mt-0 lg:flex-[3_1_0]">
              {nextFive.map((d) => (
                <div key={`${d.bill.id}-${d.on}`} className="flex min-h-12 items-center gap-3 px-3.5">
                  <span className="w-[60px] text-[14px] text-muted">{dayLabel(d.on)}</span>
                  <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">{d.bill.name}</span>
                  <span className={`text-[16px] font-semibold tabular-nums ${d.bill.amount >= 300 ? "text-warn" : ""}`}>{cents(d.bill.amount)}</span>
                </div>
              ))}
              {noDate.length > 0 && (
                <a href="/finance/bills" className="block px-3.5 py-3 text-[14px] text-muted">
                  <b className="text-accent">{noDate.length} yearly bills have no date yet</b> · add their next due date in Bills so they show here
                </a>
              )}
              <div className="px-3.5 py-2.5 text-[12px] text-muted">
                {n.yearly.list.length} bills · {n.yearly.list.map((b) => `${b.name} (${frequencyLabel(b.per_year).toLowerCase()})`).slice(0, 4).join(", ")}
                {n.yearly.list.length > 4 ? "…" : ""}
              </div>
            </section>
          </div>
        </>
      )}

      <GroupLabel
        label="SAVING FOR"
        tone="text-accent"
        right={
          <button type="button" onClick={() => setGoalOpen("new")} className="text-[14px] font-semibold text-accent">
            + New goal
          </button>
        }
      />
      {contribReady && n.goalsMonth > 0 && (
        <p className="px-1.5 pb-2 text-[13px] leading-[18px] text-muted">
          {dollars(n.goalsMonth)} a month is planned for these goals. What each of you puts in is part of Moves to Savings on your paychecks.
        </p>
      )}
      {!goals.length && <p className="bg-surface/30 border border-line-soft rounded-lg p-4 text-[14px] text-muted">Nothing yet. Add a goal, like new flooring, with what you each put in.</p>}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-3.5">
        {goals.map((g) => {
          const each = goalEach(g);
          const on = goalReachOn(g, n.today);
          const every = EVERY_LABEL[g.contrib_every ?? "month"];
          const history = fin.log.filter((l) => l.savings_id === g.id);
          const last = history[0];
          const lastChange = last && history[1] ? last.balance - history[1].balance : null;
          return (
            <section key={g.id} className="bg-surface/30 border border-line-soft rounded-lg px-3.5 py-3">
              <button type="button" onClick={() => setGoalOpen(g)} className="block w-full text-left" aria-label={`Edit ${g.name}`}>
                <div className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">{g.name}</span>
                  <span className="text-[13px] font-semibold text-accent">Edit</span>
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-[26px] leading-8 font-semibold tabular-nums">{dollars(g.balance)}</span>
                  {g.target ? <span className="text-[14px] text-muted">of {dollars(g.target)}</span> : null}
                </div>
                {g.target ? (
                  <>
                    <div className="mt-2">
                      <Progress fraction={g.balance / g.target} height={8} />
                    </div>
                    <div className="mt-1.5 flex justify-between text-[13px] text-muted">
                      <span>{g.target > g.balance ? `${dollars(g.target - g.balance)} to go` : "Goal reached"}</span>
                      <span>{Math.min(100, Math.round((g.balance / g.target) * 100))}%</span>
                    </div>
                  </>
                ) : null}
                {contribReady && (
                  <div className="mt-2 text-[13px] leading-[18px] text-muted">
                    {each > 0 ? (
                      <>
                        {(g.contrib_one ?? 0) > 0 && <>{NAME1} {dollars(g.contrib_one ?? 0)}</>}
                        {(g.contrib_one ?? 0) > 0 && (g.contrib_two ?? 0) > 0 && " + "}
                        {(g.contrib_two ?? 0) > 0 && <>{NAME2} {dollars(g.contrib_two ?? 0)}</>} {every}
                        {g.contrib_every !== "month" && <> · about {dollars(goalMonthly(g))} a month</>}
                        {g.target && on && on !== n.today && (
                          <>
                            <br />
                            <b className="text-ok">There by {dayLabel(on, { month: "long", year: "numeric" })}</b>
                          </>
                        )}
                      </>
                    ) : (
                      "Nothing going in yet. Tap to set what you each put in."
                    )}
                  </div>
                )}
                {last && (
                  <div className="mt-1 text-[12px] text-subtle">
                    Last {lastChange !== null && lastChange !== 0 ? `${lastChange > 0 ? "+" : "-"}${dollars(Math.abs(lastChange))}` : "update"}
                    {last.noted_by ? ` by ${last.noted_by === P1 ? NAME1 : NAME2}` : ""} · {dayLabel(last.noted_at.slice(0, 10))}
                  </div>
                )}
              </button>
              {contribReady && (
                <button type="button" onClick={() => setAddTo(g)} className="bg-accent hover:bg-accent-hover text-accent-ink mt-3 h-10 w-full rounded-md text-[15px] font-semibold">
                  Add money
                </button>
              )}
            </section>
          );
        })}
      </div>

      {balanceFor && (
        <NumberSheet
          title={`${balanceFor.name} balance`}
          label="Balance now"
          start={balanceFor.balance}
          hint="Type it in from the Capital One app."
          onSave={(v) => fin.actions.setSavingsBalance(balanceFor.id, v, fin.me)}
          onClose={() => setBalanceFor(null)}
        />
      )}
      {addTo && (
        <NumberSheet
          title={`Add to ${addTo.name}`}
          label="Amount going in"
          start={fin.me === P2 ? (addTo.contrib_two ?? null) : (addTo.contrib_one ?? null)}
          hint={`${dollars(addTo.balance)} saved so far. Move the money in the Capital One app, then add it here.`}
          onSave={(v) => {
            if (v > 0) fin.actions.addToSavings(addTo.id, v, fin.me);
          }}
          onClose={() => setAddTo(null)}
        />
      )}
      {putIn && <PutInSheet fund={putIn} onClose={() => setPutIn(null)} />}
      {goalOpen && <GoalSheet goal={goalOpen === "new" ? null : goalOpen} contribReady={contribReady} onClose={() => setGoalOpen(null)} />}
    </FinancePage>
  );
}

/** What each of us puts into the emergency fund, and how often. Paychecks' Moves to Savings follows it. */
function PutInSheet({ fund, onClose }: { fund: FinSavings; onClose: () => void }) {
  const { actions } = useFinance();
  const [one, setOne] = useState(moneyText(fund.contrib_one));
  const [two, setTwo] = useState(moneyText(fund.contrib_two));
  const [every, setEvery] = useState<GoalEvery>(fund.contrib_every ?? "2weeks");
  const amount = (text: string) => {
    const v = parseMoney(text);
    return v === null || Number.isNaN(v) || v <= 0 ? null : v;
  };
  const draft = { contrib_one: amount(one), contrib_two: amount(two), contrib_every: every };
  const pace = goalMonthly(draft);
  return (
    <Sheet open onClose={onClose} title="Emergency fund">
      <form
        className="flex flex-col gap-2.5 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          actions.saveGoal({ name: fund.name, target: fund.target, ...draft }, fund);
          onClose();
        }}
      >
        <h2 className="text-center text-[17px] font-semibold">What you each put in</h2>
        <p className="px-1 text-[13px] leading-[18px] text-muted">Into the emergency fund. Each of your paychecks sets this much aside under Moves to Savings.</p>
        <div className="grid grid-cols-2 gap-2">
          <MoneyField label={NAME1} value={one} onChange={setOne} />
          <MoneyField label={NAME2} value={two} onChange={setTwo} />
        </div>
        <IosSegmented
          label="How often"
          value={every}
          onChange={setEvery}
          options={[
            ["week", "Weekly"],
            ["2weeks", "Every 2 weeks"],
            ["month", "Monthly"],
          ]}
        />
        <p className="px-1 text-[13px] text-muted">{pace > 0 ? `About ${dollars(pace)} a month together.` : "Empty means nothing is planned for it."}</p>
        <button type="submit" className="bg-accent hover:bg-accent-hover text-accent-ink min-h-12 rounded-md text-[16px] font-semibold">
          Save
        </button>
      </form>
    </Sheet>
  );
}

function GoalSheet({ goal, contribReady, onClose }: { goal: FinSavings | null; contribReady: boolean; onClose: () => void }) {
  const { actions, me } = useFinance();
  const [name, setName] = useState(goal?.name ?? "");
  const [balance, setBalance] = useState(moneyText(goal?.balance));
  const [target, setTarget] = useState(moneyText(goal?.target));
  const [one, setOne] = useState(moneyText(goal?.contrib_one));
  const [two, setTwo] = useState(moneyText(goal?.contrib_two));
  const [every, setEvery] = useState<GoalEvery>(goal?.contrib_every ?? "2weeks");
  const amount = (text: string) => {
    const v = parseMoney(text);
    return v === null || Number.isNaN(v) || v <= 0 ? null : v;
  };
  // What this pace adds up to, shown as you type.
  const draft = { contrib_one: amount(one), contrib_two: amount(two), contrib_every: every };
  const pace = goalMonthly(draft);
  function save() {
    if (!name.trim()) return;
    const b = parseMoney(balance);
    const t = parseMoney(target);
    const bal = b === null || Number.isNaN(b) ? 0 : b;
    // A change saves only the name and goal that were edited; the balance has its own save
    // (with its history), and only when it was really changed here.
    actions.saveGoal({ name: name.trim(), target: t === null || Number.isNaN(t) ? null : t, ...(contribReady ? draft : {}), ...(goal ? {} : { balance: bal }) }, goal);
    if (goal && bal !== goal.balance) actions.setSavingsBalance(goal.id, bal, me);
    onClose();
  }
  return (
    <Sheet open onClose={onClose} title={goal ? goal.name : "New goal"}>
      <div className="flex flex-col gap-2.5 pt-2">
        <h2 className="text-center text-[17px] font-semibold">{goal ? "Savings goal" : "New savings goal"}</h2>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, like Honeymoon" aria-label="Name" className="w-full rounded-lg bg-well px-3 py-2.5 text-[17px] font-semibold outline-none placeholder:font-normal placeholder:text-muted" />
        <div className="grid grid-cols-2 gap-2">
          <MoneyField label="Saved so far" value={balance} onChange={setBalance} />
          <MoneyField label="Goal" value={target} onChange={setTarget} />
        </div>
        {contribReady && (
          <>
            <div className="pt-1 text-[12px] font-semibold tracking-[0.6px] text-muted">WHAT YOU EACH PUT IN</div>
            <div className="grid grid-cols-2 gap-2">
              <MoneyField label={NAME1} value={one} onChange={setOne} />
              <MoneyField label={NAME2} value={two} onChange={setTwo} />
            </div>
            <IosSegmented
              label="How often"
              value={every}
              onChange={setEvery}
              options={[
                ["week", "Weekly"],
                ["2weeks", "Every 2 weeks"],
                ["month", "Monthly"],
              ]}
            />
            <p className="px-1 text-[13px] text-muted">{pace > 0 ? `About ${dollars(pace)} a month together.` : "Leave these empty if you'll just add money when you can."}</p>
          </>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={save} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-12 flex-1 rounded-md text-[16px] font-semibold">
            {goal ? "Save" : "Add goal"}
          </button>
          {goal && (
            <button
              type="button"
              onClick={async () => {
                if (!(await askConfirm({ title: `Delete "${goal.name}"?`, confirm: "Delete", danger: true }))) return;
                actions.deleteGoal(goal.id);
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
