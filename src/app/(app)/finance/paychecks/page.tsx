"use client";

// Paychecks: each of us with pay, take-home (from a paystub, or
// an estimate), and what each payday sends to Bills, Spending, Savings and Left over; then this
// month's paydays. Change the other person's hourly rate in one place and everything follows. Each part of
// the plan can be linked to the account it goes to (Accounts: a bank name and the last 4).
import { P1, NAME1, NAME2, INITIAL1, INITIAL2 } from "@/lib/people";
import { useState } from "react";
import Link from "next/link";
import { IosSegmented } from "@/components/ios";
import { Sheet } from "@/components/sheet";
import { FinancePage, GroupLabel, MoneyField, moneyText, parseMoney } from "@/components/finance/parts";
import { dayLabel, monthName, useFinanceNumbers } from "@/components/finance/use-numbers";
import { useFinance } from "@/lib/finance";
import { PLAN_PARTS, accountNameOk, cents, checksPerYear, grossPerCheck, paydaySplit, planAccounts, takeHome, type FinPay, type PlanAccounts } from "@/lib/finance-math";
import { todayISO } from "@/lib/dates";

// The paydays table on a computer: date, who, landed or coming, then the four parts and take-home.
const DAY_COLS = "lg:grid-cols-[92px_84px_minmax(64px,1fr)_repeat(4,minmax(70px,110px))_minmax(92px,130px)]";

const COLORS = { bills: "var(--accent)", spending: "var(--area-2)", savings: "var(--ok)", left: "var(--blue)" };

export default function PaychecksPage() {
  const n = useFinanceNumbers();
  const fin = useFinance();
  const [payFor, setPayFor] = useState<FinPay | null>(null);
  const [stubFor, setStubFor] = useState<FinPay | null>(null);
  const [acctFor, setAcctFor] = useState<FinPay | null>(null);
  // Accounts are kept in fin_people.sends, so they can be linked once that column exists.
  const canLink = fin.people.some((p) => p.sends !== undefined);

  const people = [...fin.people].sort((a) => (a.person === P1 ? -1 : 1));
  const days = n.pay
    .flatMap((x) => x.days.map((d) => ({ d, p: x.p, net: x.net.amount, split: paydaySplit(fin, x.p) })))
    .sort((a, b) => a.d.localeCompare(b.d) || (a.p.person === P1 ? -1 : 1));

  return (
    <FinancePage title="Paychecks" sub={`${monthName(n.month)} · ${n.checks} paychecks · ${cents(n.moneyIn)}`}>
      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
        {people.map((p) => {
          const th = takeHome(p, fin.paystubs);
          const s = paydaySplit(fin, p);
          const neg = s.free < 0;
          const acct = planAccounts(p, fin.people.find((x) => x.person !== p.person));
          return (
            <section key={p.person} className="rounded-lg bg-surface px-4 py-3.5 lg:px-5 lg:py-[18px]">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-pill text-[15px] font-semibold text-paper" style={{ background: p.person === P1 ? "var(--blue)" : "var(--pink)" }}>
                  {p.person === P1 ? INITIAL1 : INITIAL2}
                </span>
                <span className="flex-1">
                  <span className="block text-[17px] font-semibold">{p.person === P1 ? NAME1 : NAME2}</span>
                  <span className="block text-[13px] text-muted">{p.frequency === "weekly" ? "Every Friday" : "Every other Friday"} · lands in Bills checking</span>
                </span>
              </div>
              <div className="mt-3 flex items-center gap-2.5 rounded-lg bg-well px-3 py-2.5">
                <span className="flex-1">
                  <span className="block text-[12px] font-semibold tracking-[0.6px] text-muted uppercase">{p.pay_type === "salary" ? "Salary" : `Hourly rate · ${p.hours_per_check ?? 0} hrs a check`}</span>
                  <span className="block text-[17px] font-semibold tabular-nums">
                    {p.pay_type === "salary" ? `${cents(p.annual_salary ?? 0).replace(".00", "")} a year` : `${cents(p.hourly_rate ?? 0)} an hour`}
                  </span>
                  <span className="block text-[13px] text-muted tabular-nums">
                    {p.pay_type === "salary"
                      ? `About ${cents((p.annual_salary ?? 0) / 2080)} an hour (40 hours a week)`
                      : `About ${cents(grossPerCheck(p) * checksPerYear(p)).replace(/\.\d\d$/, "")} a year`}
                  </span>
                </span>
                <button type="button" onClick={() => setPayFor(p)} className="h-[34px] rounded-pill bg-surface px-3 text-[14px] font-semibold text-accent">
                  Change
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[13px] text-muted">Before taxes</div>
                  <div className="text-[20px] font-semibold tabular-nums lg:text-[24px]">{cents(grossPerCheck(p))}</div>
                </div>
                <div>
                  <div className="text-[13px] text-muted">Take-home</div>
                  <div className="text-[20px] font-semibold tabular-nums lg:text-[24px]">{cents(th.amount)}</div>
                  <span className={`mt-0.5 inline-block rounded-pill px-2 py-0.5 text-[12px] font-semibold ${th.real ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"}`}>
                    {th.real ? "From paystub" : "Estimate · add a paystub"}
                  </span>
                </div>
              </div>
              <div className="mt-3.5 flex min-h-[30px] items-center gap-2">
                <span className="flex-1 text-[12px] font-semibold tracking-[0.6px] text-muted uppercase">Each payday</span>
                {canLink && (
                  <button type="button" onClick={() => setAcctFor(p)} className="h-[30px] rounded-pill bg-well px-3 text-[13px] font-semibold text-accent">
                    {PLAN_PARTS.some((k) => acct[k]) ? "Accounts" : "Link accounts"}
                  </button>
                )}
              </div>
              <div className="mt-2 flex h-2.5 gap-0.5 overflow-hidden rounded-pill">
                <span style={{ flex: Math.max(0, s.toBills), background: COLORS.bills }} />
                <span style={{ flex: Math.max(0, s.toSpending), background: COLORS.spending }} />
                <span style={{ flex: Math.max(0, s.toSavings), background: COLORS.savings }} />
                <span style={{ flex: Math.max(0, s.toLeft), background: COLORS.left }} />
              </div>
              <div className="mt-2">
                {(
                  [
                    ["Stays in Bills", s.toBills, COLORS.bills, acct.bills],
                    ["Moves to Spending", s.toSpending, COLORS.spending, acct.spending],
                    ["Moves to Savings", s.toSavings, COLORS.savings, acct.savings],
                    ["Left over · personal", s.toLeft, COLORS.left, acct.left],
                  ] as const
                ).map(([l, v, c, to]) => (
                  <div key={l} className="flex min-h-[30px] items-center gap-2 py-0.5 text-[15px]">
                    <span className="size-2.5 shrink-0 rounded-pill" style={{ background: c }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{l}</span>
                      {/* The account this part goes to, once it's linked. */}
                      {to ? <span className="block truncate text-[12.5px] leading-4 text-muted">{to}</span> : null}
                    </span>
                    <span className={`font-semibold tabular-nums ${v < 0 ? "text-err" : ""}`}>{cents(v)}</span>
                  </div>
                ))}
              </div>
              {s.savings && (
                <p className="mt-1 text-[13px] leading-[18px] text-muted tabular-nums">
                  {s.savings.total > 0
                    ? `Moves to Savings comes from the Savings page: ${[
                        s.savings.goals > 0 ? `${cents(s.savings.goals)} for goals` : "",
                        s.savings.emergency > 0 ? `${cents(s.savings.emergency)} for the emergency fund` : "",
                      ]
                        .filter(Boolean)
                        .join(", ")}.`
                    : "Nothing is planned on the Savings page yet, so it all shows as Left over."}{" "}
                  <Link href="/finance/savings" className="font-semibold text-accent">
                    Change on Savings
                  </Link>
                </p>
              )}
              {!neg && s.toLeft < 0 && <p className="mt-1 text-[13px] font-semibold text-err">What&apos;s planned on the Savings page is more than what&apos;s left after bills and spending.</p>}
              {s.billsInSpending > 0 && (
                <p className="mt-1 text-[13px] leading-[18px] text-muted tabular-nums">Moves to Spending includes {cents(s.billsInSpending)} for bills you pay from Spending.</p>
              )}
              {s.toCards > 0 && (
                <p className={`mt-1 text-[13px] leading-[18px] tabular-nums ${s.leftAfterCards < 0 && !neg ? "font-semibold text-err" : "text-muted"}`}>
                  {p.person === P1 ? NAME1 : NAME2}&apos;s card and loan payments ({cents(s.toCards)} a payday) come out of Left over, which leaves {cents(s.leftAfterCards)}.{" "}
                  <Link href="/finance/debts" className="font-semibold text-accent">
                    See which
                  </Link>
                </p>
              )}
              {neg && <p className="mt-1 text-[13px] font-semibold text-err">Bills and spending are more than this paycheck. Check the split or the plan.</p>}
              <button type="button" onClick={() => setStubFor(p)} className="mt-2.5 h-[42px] w-full rounded-pill bg-well text-[15px] font-semibold text-accent">
                {th.real ? "Update from a paystub" : "Add a paystub"}
              </button>
            </section>
          );
        })}
      </div>
      <p className="px-1.5 pt-2 text-[13px] leading-[18px] text-muted">
        Shared bills, shared cards and loans, and the spending plan split {Math.round(n.people.share * 100)} / {100 - Math.round(n.people.share * 100)}
        {fin.settings.split_mode === "pay" ? " by take-home" : ""}; each of your own bills stays yours. Savings gets what the Savings page plans, and the rest is Left over. Card payments come out of Left over.
      </p>

      <GroupLabel label={monthName(n.month).toUpperCase()} right={<span className="text-[13px] font-semibold text-muted tabular-nums">{cents(n.moneyIn)}</span>} />
      <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
        {/* Computer: the columns are named on top. They shrink to fit a small laptop or a tablet on its side. */}
        <div className={`hidden min-h-9 items-center gap-3 px-3.5 text-[12px] font-semibold tracking-[0.4px] text-muted uppercase lg:grid ${DAY_COLS}`}>
          <span>Payday</span>
          <span>Who</span>
          <span />
          <span className="text-right">Bills</span>
          <span className="text-right">Spending</span>
          <span className="text-right">Savings</span>
          <span className="text-right">Left over</span>
          <span className="text-right">Take-home</span>
        </div>
        {days.map(({ d, p, net, split }) => {
          const landed = d <= n.today;
          const next = !landed && days.find((x) => x.d > n.today)?.d === d;
          return (
            <div key={`${p.person}-${d}`} className={`flex min-h-[50px] items-center gap-3 px-3.5 lg:grid ${DAY_COLS}`}>
              <span className={`w-[64px] text-[14px] font-semibold lg:w-auto ${landed ? "text-muted" : ""}`}>{dayLabel(d, { weekday: "short", month: "short", day: "numeric" })}</span>
              <span className="flex items-center gap-2 text-[15px]">
                <span className="flex size-6 items-center justify-center rounded-pill text-[11px] font-semibold text-paper" style={{ background: p.person === P1 ? "var(--blue)" : "var(--pink)" }}>
                  {p.person === P1 ? INITIAL1 : INITIAL2}
                </span>
                <span className="hidden lg:inline">{p.person === P1 ? NAME1 : NAME2}</span>
              </span>
              <span className={`flex-1 text-[15px] font-semibold ${landed ? "text-ok" : next ? "text-accent" : "text-muted"}`}>{landed ? "Landed" : next ? "Next payday" : "Coming"}</span>
              <span className="hidden text-right text-[14px] tabular-nums lg:block">{cents(split.toBills)}</span>
              <span className="hidden text-right text-[14px] tabular-nums lg:block">{cents(split.toSpending)}</span>
              <span className="hidden text-right text-[14px] tabular-nums lg:block">{cents(split.toSavings)}</span>
              <span className="hidden text-right text-[14px] tabular-nums lg:block">{cents(split.toLeft)}</span>
              <span className={`text-right text-[16px] font-semibold tabular-nums ${landed ? "text-ok" : ""}`}>{cents(net)}</span>
            </div>
          );
        })}
      </section>

      {payFor && <PaySheet p={payFor} onClose={() => setPayFor(null)} />}
      {stubFor && <StubSheet p={stubFor} onClose={() => setStubFor(null)} />}
      {acctFor && <AccountsSheet p={acctFor} start={planAccounts(acctFor, fin.people.find((x) => x.person !== acctFor.person))} onClose={() => setAcctFor(null)} />}
    </FinancePage>
  );
}

function PaySheet({ p, onClose }: { p: FinPay; onClose: () => void }) {
  const { actions } = useFinance();
  const [type, setType] = useState(p.pay_type);
  const [salary, setSalary] = useState(moneyText(p.annual_salary));
  const [rate, setRate] = useState(moneyText(p.hourly_rate));
  const [hours, setHours] = useState(moneyText(p.hours_per_check));
  const [freq, setFreq] = useState(p.frequency);
  const [payday, setPayday] = useState(p.first_payday);
  const name = p.person === P1 ? NAME1 : NAME2;
  function save() {
    actions.updatePay(p.person, {
      pay_type: type,
      annual_salary: type === "salary" ? parseMoney(salary) : p.annual_salary,
      hourly_rate: type === "hourly" ? parseMoney(rate) : p.hourly_rate,
      hours_per_check: type === "hourly" ? parseMoney(hours) : p.hours_per_check,
      frequency: freq,
      first_payday: payday || p.first_payday,
    });
    onClose();
  }
  return (
    <Sheet open onClose={onClose} title={`${name}'s pay`}>
      <div className="flex flex-col gap-2.5 pt-2">
        <h2 className="text-center text-[17px] font-semibold">{name}&apos;s pay</h2>
        <IosSegmented label="Pay type" value={type} onChange={setType} options={[["salary", "Salary"], ["hourly", "Hourly"]]} />
        {type === "salary" ? (
          <MoneyField label="Salary a year" value={salary} onChange={setSalary} />
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <MoneyField label="Hourly rate" value={rate} onChange={setRate} />
            <MoneyField label="Hours a check" value={hours} onChange={setHours} prefix="" />
          </div>
        )}
        <IosSegmented label="How often" value={freq} onChange={setFreq} options={[["weekly", "Every week"], ["biweekly", "Every 2 weeks"]]} />
        <label className="block rounded-lg bg-well px-3 py-2">
          <span className="block text-[11px] font-semibold tracking-[0.5px] text-muted uppercase">Any real payday</span>
          <input type="date" value={payday} onChange={(e) => setPayday(e.target.value)} className="w-full bare bg-transparent text-[16px] font-semibold outline-none" />
        </label>
        <p className="px-1 text-[13px] text-muted">Take-home follows on its own: it&apos;s an estimate until the next paystub.</p>
        <button type="button" onClick={save} className="bg-accent hover:bg-accent-hover text-accent-ink mt-1 min-h-[50px] rounded-md text-[17px] font-semibold">
          Save
        </button>
      </div>
    </Sheet>
  );
}

/** Which account each part of the plan goes to. A bank name and the last 4 at most. */
function AccountsSheet({ p, start, onClose }: { p: FinPay; start: PlanAccounts; onClose: () => void }) {
  const { actions } = useFinance();
  const [f, setF] = useState<PlanAccounts>(start);
  const name = p.person === P1 ? NAME1 : NAME2;
  const bad = PLAN_PARTS.some((k) => !accountNameOk(f[k]));
  function save() {
    if (bad) return;
    const accounts = { bills: f.bills.trim(), spending: f.spending.trim(), savings: f.savings.trim(), left: f.left.trim() };
    // Kept beside whatever else is saved in `sends`, so nothing there is lost.
    const kept = p.sends ?? { spots: [], rest: { label: "", bank: null, kind: "personal" as const } };
    actions.updatePay(p.person, { sends: { ...kept, accounts } });
    onClose();
  }
  return (
    <Sheet open onClose={onClose} title={`${name}'s accounts`}>
      <div className="flex flex-col gap-2.5 pt-2">
        <h2 className="text-center text-[17px] font-semibold">Where {name}&apos;s paycheck goes</h2>
        <p className="px-1 text-[13px] leading-[18px] text-muted">The account each part of the plan goes to. A bank name and the last 4 at most, like Capital One 0622. Never a full account number.</p>
        <BankField label="Stays in Bills" value={f.bills} onChange={(v) => setF({ ...f, bills: v })} placeholder="Like Capital One 0622" />
        <BankField label="Moves to Spending" value={f.spending} onChange={(v) => setF({ ...f, spending: v })} placeholder="Like Capital One 4124" />
        <BankField label="Moves to Savings" value={f.savings} onChange={(v) => setF({ ...f, savings: v })} placeholder="Like Capital One 1021" />
        <BankField label="Left over · personal" value={f.left} onChange={(v) => setF({ ...f, left: v })} placeholder="Like Chase or UCCU" />
        {bad && <p className="px-1 text-[13px] font-semibold text-err">Only the last 4 numbers of an account, please.</p>}
        <button type="button" onClick={save} disabled={bad} className="mt-1 h-12 rounded-md bg-accent text-[16px] font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60">
          Save
        </button>
      </div>
    </Sheet>
  );
}

function BankField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="block rounded-lg bg-well px-3 py-2">
      <span className="block text-[11px] font-semibold tracking-[0.5px] text-muted uppercase">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={40}
        className="bare w-full min-w-0 bg-transparent text-[15px] font-semibold outline-none placeholder:font-normal placeholder:text-muted"
      />
    </label>
  );
}

function StubSheet({ p, onClose }: { p: FinPay; onClose: () => void }) {
  const { actions, paystubs } = useFinance();
  const [paidOn, setPaidOn] = useState(todayISO());
  const [gross, setGross] = useState(moneyText(grossPerCheck(p)));
  const [net, setNet] = useState("");
  const name = p.person === P1 ? NAME1 : NAME2;
  const mine = paystubs.filter((s) => s.person === p.person).slice(0, 5);
  const netN = parseMoney(net);
  return (
    <Sheet open onClose={onClose} title={`${name}'s paystub`}>
      <form
        className="flex flex-col gap-2.5 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (netN === null || Number.isNaN(netN)) return;
          const g = parseMoney(gross);
          actions.addPaystub({ person: p.person, paid_on: paidOn, gross: g === null || Number.isNaN(g) ? null : g, take_home: netN });
          onClose();
        }}
      >
        <h2 className="text-center text-[17px] font-semibold">{name}&apos;s paystub</h2>
        <label className="block rounded-lg bg-well px-3 py-2">
          <span className="block text-[11px] font-semibold tracking-[0.5px] text-muted uppercase">Paid on</span>
          <input type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} className="w-full bare bg-transparent text-[16px] font-semibold outline-none" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <MoneyField label="Gross (before taxes)" value={gross} onChange={setGross} />
          <MoneyField label="Take-home (net)" value={net} onChange={setNet} />
        </div>
        <p className="px-1 text-[13px] text-muted">The net pay line on the stub. Every payday after this uses it.</p>
        <button type="submit" disabled={netN === null || Number.isNaN(netN)} className="bg-accent hover:bg-accent-hover text-accent-ink mt-1 min-h-[50px] rounded-md text-[17px] font-semibold">
          Save paystub
        </button>
        {mine.length > 0 && (
          <div className="bg-surface/30 rounded-lg divide-y divide-line-soft mt-1 overflow-hidden border border-line-soft">
            {mine.map((s) => (
              <div key={s.id} className="flex min-h-11 items-center gap-3 px-3.5 text-[14px]">
                <span className="w-24 text-muted">{dayLabel(s.paid_on)}</span>
                <span className="flex-1 font-semibold tabular-nums">{cents(s.take_home)}</span>
                <button type="button" onClick={() => actions.deletePaystub(s.id)} className="text-[13px] font-semibold text-err">
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </form>
    </Sheet>
  );
}
