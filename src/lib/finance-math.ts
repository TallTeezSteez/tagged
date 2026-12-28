// Plain file (no "use client"): the Finance types and every number Finance shows, so the
// screens, the Excel export and the home server routes all count the same way.
import { P1, P2 } from "@/lib/people";
import tokens from "../../theme/tokens.json";
import type { Expense } from "@/lib/types";

export type FinPerson = "one" | "two";
export type FinWho = FinPerson | "both";

export type FinSettings = {
  id: number;
  split_mode: "pay" | "percent";
  split_one: number;
  emergency_months: number;
  keep_months: number;
  server_base_url: string | null;
  bills_balance: number | null;
  bills_balance_at: string | null;
  bills_balance_by: FinPerson | null;
  /** The Spending account's typed-in balance. Not there (undefined) until the
   *  accounts_freezer_stores migration is applied. */
  spending_balance?: number | null;
  spending_balance_at?: string | null;
  spending_balance_by?: FinPerson | null;
};

export type FinPay = {
  person: FinPerson;
  pay_type: "salary" | "hourly";
  annual_salary: number | null;
  hourly_rate: number | null;
  hours_per_check: number | null;
  frequency: "weekly" | "biweekly";
  first_payday: string; // "YYYY-MM-DD"
  take_home: number | null;
  est_pct: number | null;
  take_home_is_estimate: boolean;
  /** What this person really sends each payday now (typed in), and the bank each part goes to.
   * From the payday_sends migration: undefined until it's applied, null until typed in. */
  send_bills?: number | null;
  send_savings?: number | null;
  bills_bank?: string | null;
  spending_bank?: string | null;
  savings_bank?: string | null;
  /** The same thing as a list of any number of spots, plus where what's left goes. From the
   * payday_spots migration: undefined until it's applied, null until this person saves one. */
  sends?: PaySends | null;
};

/** What a spot counts as, so it can be held up against the plan. */
export type SendKind = "bills" | "spending" | "savings" | "personal";
export const SEND_KINDS: [SendKind, string][] = [
  ["bills", "Bills"],
  ["spending", "Spending"],
  ["savings", "Savings"],
  ["personal", "Mine"],
];
export type SendSpot = { id: string; label: string; amount: number; bank: string | null; kind: SendKind };
export type PaySends = { spots: SendSpot[]; rest: { label: string; bank: string | null; kind: SendKind }; accounts?: { bills: string; spending: string; savings: string; left: string } };

export type FinPaystub = { id: string; person: FinPerson; paid_on: string; gross: number | null; take_home: number; created_at: string };

export type FinBill = {
  id: string;
  name: string;
  who: FinWho;
  category: string;
  amount: number;
  per_year: number;
  due_day: number | null;
  next_due: string | null;
  account: "bills" | "spending";
  autopay: boolean;
  /** An auto-delivery, like Chewy's auto-ship. */
  auto_delivery: boolean;
  /** The bill's website, https only. */
  link: string | null;
  active: boolean;
  notes: string;
  position: number;
  created_at: string;
  /** Who changed it last (a login id) and when, filled in by the database. */
  updated_at?: string | null;
  updated_by?: string | null;
};

/** A bill marked paid for one of its due dates. */
export type FinBillPayment = { bill_id: string; due_on: string; paid_on: string; paid_by: FinPerson | null };

export type FinPlan = { id: string; category: string; monthly: number; color: string; position: number };

export type FinDebt = {
  id: string;
  name: string;
  kind: "card" | "loan";
  who: FinWho;
  balance: number | null;
  apr: number | null;
  promo_until: string | null;
  apr_after: number | null;
  minimum: number | null;
  planned: number | null;
  due_day: number | null;
  paid_in_full: boolean;
  notes: string;
  position: number;
  created_at: string;
  updated_at?: string | null;
  updated_by?: string | null;
  /** The bill that pays it (a car loan's monthly payment in Bills). Undefined until the
   *  loan_bill_link migration is applied. */
  bill_id?: string | null;
};

export type GoalEvery = "week" | "2weeks" | "month";
export type FinSavings = {
  id: string;
  name: string;
  kind: "emergency" | "yearly" | "goal";
  balance: number;
  target: number | null;
  position: number;
  updated_at: string;
  /** What each of us puts in, and how often (undefined until the migration is applied). */
  contrib_one?: number | null;
  contrib_two?: number | null;
  contrib_every?: GoalEvery;
};

export type FinBalanceLog = { id: string; savings_id: string | null; account: "savings" | "bills"; balance: number; noted_by: FinPerson | null; noted_at: string };

export type FinData = {
  settings: FinSettings;
  people: FinPay[];
  paystubs: FinPaystub[];
  bills: FinBill[];
  plan: FinPlan[];
  debts: FinDebt[];
  savings: FinSavings[];
  log: FinBalanceLog[];
  /** Paid marks. Undefined until the migration is applied. */
  payments?: FinBillPayment[];
};

/** Interest at or over this is a pay-down priority. */
export const HIGH_APR = 8;

// ---------- Dates (local, "YYYY-MM-DD") ----------

const pad = (n: number) => String(n).padStart(2, "0");
export const isoOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parts = (iso: string) => iso.split("-").map(Number) as [number, number, number];
export const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
const dayNumber = (iso: string) => {
  const [y, m, d] = parts(iso);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
};
const fromDayNumber = (n: number) => {
  const d = new Date(n * 86400000);
  return isoOf(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};
export const addDaysISO = (iso: string, days: number) => fromDayNumber(dayNumber(iso) + days);
export function addMonthsISO(iso: string, months: number) {
  const [y, m, d] = parts(iso);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  return isoOf(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}
/** First and last day of the month an ISO date is in. */
export function monthRange(iso: string) {
  const [y, m] = parts(iso);
  return { start: isoOf(y, m - 1, 1), end: isoOf(y, m - 1, daysInMonth(y, m - 1)) };
}
export const monthKey = (iso: string) => iso.slice(0, 7);

// ---------- Money ----------

export const round2 = (n: number) => Math.round(n * 100) / 100;
/** "$1,234" (no cents). */
export const dollars = (n: number) => `${n < 0 ? "-" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
/** "$1,234.56". */
export const cents = (n: number) =>
  `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ---------- Bills ----------

/** A bill's cost turned into a monthly amount. */
export const billMonthly = (b: Pick<FinBill, "amount" | "per_year">) => (b.amount * b.per_year) / 12;
export const isMonthly = (b: Pick<FinBill, "per_year">) => b.per_year === 12;
/** Bills paid once or twice a year: they come from the Yearly bills set-aside. */
export const isYearly = (b: Pick<FinBill, "per_year">) => b.per_year <= 2;

/** How many weeks apart the payments are, when that's a round number of weeks or half weeks
 *  (1 to 12), else null. */
export function weeksBetween(perYear: number): number | null {
  if (!(perYear > 4)) return null;
  const weeks = 52 / perYear;
  const half = Math.round(weeks * 2) / 2;
  return Math.abs(weeks - half) < 0.04 && half >= 1 && half <= 12 ? half : null;
}
/** Payments a year for a bill paid every `weeks` weeks. */
export const perYearForWeeks = (weeks: number) => Math.round(5200 / weeks) / 100;

export function frequencyLabel(perYear: number) {
  if (perYear === 12) return "Monthly";
  if (perYear === 1) return "Once a year";
  if (perYear === 2) return "Twice a year";
  if (perYear === 4) return "Every 3 months";
  if (perYear === 6) return "Every 2 months";
  if (perYear === 26) return "Every 2 weeks";
  if (perYear === 52) return "Weekly";
  // "Every N weeks" bills are saved as 52 ÷ N payments a year (every 6 weeks is 8.67).
  const weeks = weeksBetween(perYear);
  if (weeks !== null) return `Every ${weeks} weeks`;
  return `${perYear}× a year`;
}

export function ordinal(n: number) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${s}`;
}

export type BillDate = { bill: FinBill; on: string; guessed: boolean };

/**
 * Every date a bill comes out between two days (both included). Monthly bills use their due
 * day (no day yet: the last day of the month, so nothing comes up short). Other bills step
 * from next_due. A non-monthly bill with no date yet shows its monthly share at month end.
 */
export function billDates(bills: FinBill[], from: string, to: string): BillDate[] {
  const out: BillDate[] = [];
  for (const b of bills) {
    if (!b.active) continue;
    if (isMonthly(b)) {
      let cursor = monthRange(from).start;
      while (cursor <= to) {
        const [y, m] = parts(cursor);
        const last = daysInMonth(y, m - 1);
        const on = isoOf(y, m - 1, Math.min(b.due_day ?? last, last));
        if (on >= from && on <= to) out.push({ bill: b, on, guessed: b.due_day === null });
        cursor = addMonthsISO(cursor, 1);
      }
    } else if (b.next_due) {
      const months = 12 / b.per_year;
      const stepMonths = Number.isInteger(months);
      const days = Math.max(1, Math.round(365 / b.per_year));
      let on = b.next_due;
      let guard = 0;
      // Step back to the first date on or after `from` (next_due may be in the past).
      while (on > from && guard++ < 400) {
        const prev = stepMonths ? addMonthsISO(on, -months) : addDaysISO(on, -days);
        if (prev < from) break;
        on = prev;
      }
      while (on < from && guard++ < 800) on = stepMonths ? addMonthsISO(on, months) : addDaysISO(on, days);
      while (on <= to && guard++ < 1200) {
        out.push({ bill: b, on, guessed: false });
        on = stepMonths ? addMonthsISO(on, months) : addDaysISO(on, days);
      }
    }
  }
  return out.sort((a, b) => a.on.localeCompare(b.on) || a.bill.position - b.bill.position);
}

/** Bills with no date yet that aren't monthly: counted as their monthly share. */
export const undatedBills = (bills: FinBill[]) => bills.filter((b) => b.active && !isMonthly(b) && !b.next_due);

/** What a bill costs this month: its real dates plus the monthly share of undated ones. */
export function billsThisMonth(bills: FinBill[], today: string) {
  const { start, end } = monthRange(today);
  const dated = billDates(bills, start, end);
  const undated = undatedBills(bills);
  const total = dated.reduce((n, d) => n + d.bill.amount, 0) + undated.reduce((n, b) => n + billMonthly(b), 0);
  const paid = dated.filter((d) => d.on < today).reduce((n, d) => n + d.bill.amount, 0);
  return { total: round2(total), paid: round2(paid), toGo: round2(total - paid), dated, undated };
}

/** Average monthly bills (every active bill's monthly amount). */
export const monthlyBills = (bills: FinBill[]) => round2(bills.filter((b) => b.active).reduce((n, b) => n + billMonthly(b), 0));

/**
 * "Should be in Bills checking": what the rest of this month's Bills-account bills need, from
 * today on, stepping down on each due date, and next month's starting amount. Paychecks still
 * coming aren't counted, so it's always enough.
 */
export function billsCountdown(bills: FinBill[], today: string) {
  const fromBills = bills.filter((b) => b.account === "bills");
  const { end } = monthRange(today);
  const left = billDates(fromBills, today, end);
  const undated = undatedBills(fromBills).reduce((n, b) => n + billMonthly(b), 0);
  const needNow = round2(left.reduce((n, d) => n + d.bill.amount, 0) + undated);
  // Today's number, then what's left right after each due date (bills due today are in today's).
  const steps: { on: string; left: number }[] = [{ on: today, left: needNow }];
  let running = needNow;
  const byDay = new Map<string, number>();
  for (const d of left) byDay.set(d.on, (byDay.get(d.on) ?? 0) + d.bill.amount);
  if (undated) byDay.set(end, (byDay.get(end) ?? 0) + undated);
  for (const [on, amount] of [...byDay].sort((a, b) => a[0].localeCompare(b[0]))) {
    running = round2(running - amount);
    if (on === today) steps[0] = { on: today, left: needNow };
    else steps.push({ on, left: Math.max(0, running) });
  }
  const nextStart = addDaysISO(end, 1);
  const next = monthRange(nextStart);
  const nextNeed = round2(
    billDates(fromBills, next.start, next.end).reduce((n, d) => n + d.bill.amount, 0) + undated,
  );
  return { needNow, steps, nextStart, nextNeed, guessedDays: left.filter((d) => d.guessed).length };
}

// ---------- Pay ----------

export const checksPerYear = (p: Pick<FinPay, "frequency">) => (p.frequency === "weekly" ? 52 : 26);

/** Before taxes, each check. */
export function grossPerCheck(p: FinPay) {
  if (p.pay_type === "salary") return round2((p.annual_salary ?? 0) / checksPerYear(p));
  return round2((p.hourly_rate ?? 0) * (p.hours_per_check ?? 0));
}

/**
 * Take-home each check. The newest paystub is the real number. When there's none, or the
 * pay changed since (hourly rate), it's an estimate from the last real take-home share.
 */
export function takeHome(p: FinPay, stubs: FinPaystub[]): { amount: number; real: boolean; stub: FinPaystub | null } {
  const mine = stubs.filter((s) => s.person === p.person).sort((a, b) => b.paid_on.localeCompare(a.paid_on));
  const stub = mine[0] ?? null;
  const gross = grossPerCheck(p);
  if (stub) {
    const sameGross = !stub.gross || Math.abs(stub.gross - gross) < 0.5;
    if (sameGross) return { amount: stub.take_home, real: true, stub };
    const share = stub.gross ? stub.take_home / stub.gross : p.est_pct ?? 0.7;
    return { amount: round2(gross * share), real: false, stub };
  }
  if (!p.take_home_is_estimate && p.take_home !== null) return { amount: p.take_home, real: true, stub: null };
  // The typed-in estimate stands until the pay changes; then it follows the pay at the same share.
  const share = p.est_pct ?? (p.take_home && gross ? p.take_home / gross : 0.7);
  const fromShare = round2(gross * share);
  const typedStillFits = p.take_home !== null && Math.abs(p.take_home - fromShare) < 1;
  return { amount: typedStillFits ? p.take_home! : fromShare, real: false, stub: null };
}

/** Every payday for one person between two days (both included). */
export function paydays(p: FinPay, from: string, to: string) {
  const step = p.frequency === "weekly" ? 7 : 14;
  const first = dayNumber(p.first_payday);
  const start = dayNumber(from);
  let n = first + Math.ceil((start - first) / step) * step;
  const out: string[] = [];
  const end = dayNumber(to);
  for (; n <= end; n += step) out.push(fromDayNumber(n));
  return out;
}

/** Average take-home a month. */
export const monthlyTakeHome = (p: FinPay, stubs: FinPaystub[]) => round2((takeHome(p, stubs).amount * checksPerYear(p)) / 12);

// ---------- Who pays what ----------

/** the owner's share (0–1) of shared bills and the spending plan. */
export function firstShare(d: Pick<FinData, "settings" | "people" | "paystubs">) {
  if (d.settings.split_mode === "percent") return d.settings.split_one / 100;
  const w = d.people.find((p) => p.person === P1);
  const j = d.people.find((p) => p.person === P2);
  const wm = w ? monthlyTakeHome(w, d.paystubs) : 0;
  const jm = j ? monthlyTakeHome(j, d.paystubs) : 0;
  return wm + jm > 0 ? wm / (wm + jm) : 0.5;
}

/**
 * Each person's monthly bills: their own bills, plus their share of the "Both" bills.
 * `fromSpending` is the part of each person's total that's paid from the Spending account
 * (a bill's "Paid from"), so a payday can send that money to Spending instead of leaving it
 * in Bills.
 */
export function billsByPerson(d: FinData) {
  const share = firstShare(d);
  let one = 0;
  let two = 0;
  let own = { [P1]: 0, [P2]: 0 };
  let shared = 0;
  const fromSpending = { [P1]: 0, [P2]: 0 };
  for (const b of d.bills) {
    if (!b.active) continue;
    const m = billMonthly(b);
    const w = b.who === P1 ? m : b.who === P2 ? 0 : m * share;
    const j = m - w;
    one += w;
    two += j;
    if (b.who === P1) own = { ...own, [P1]: own[P1] + m };
    else if (b.who === P2) own = { ...own, [P2]: own[P2] + m };
    else shared += m;
    if (b.account === "spending") {
      fromSpending[P1] += w;
      fromSpending[P2] += j;
    }
  }
  return {
    share,
    [P1]: round2(one),
    [P2]: round2(two),
    shared: round2(shared),
    own: { [P1]: round2(own[P1]), [P2]: round2(own[P2]) },
    fromSpending: { [P1]: round2(fromSpending[P1]), [P2]: round2(fromSpending[P2]) },
  };
}

export const planTotal = (plan: FinPlan[]) => round2(plan.reduce((n, p) => n + p.monthly, 0));

/**
 * Each person's monthly card and loan payments: their own cards and loans, plus their share of
 * the "Both" ones (the same split as shared bills). Left out: cards paid in full each month
 * (that's this month's spending, already in the plan) and anything linked to a bill (already
 * counted in Bills). The amount is the planned payment, or the minimum when there's no plan.
 * These aren't part of Stays in Bills: each person pays them out of their Left over.
 */
export function debtsByPerson(d: Pick<FinData, "debts" | "bills" | "settings" | "people" | "paystubs">) {
  const share = firstShare(d);
  const rows = d.debts
    .filter((x) => !x.paid_in_full && !debtBill(x, d.bills))
    .map((x) => {
      const monthly = x.planned || x.minimum || 0;
      const one = x.who === P1 ? monthly : x.who === P2 ? 0 : monthly * share;
      return { debt: x, monthly, [P1]: round2(one), [P2]: round2(monthly - one) };
    })
    .filter((r) => r.monthly > 0);
  const sum = (f: (r: (typeof rows)[number]) => number) => round2(rows.reduce((n, r) => n + f(r), 0));
  return {
    rows,
    [P1]: sum((r) => r[P1]),
    [P2]: sum((r) => r[P2]),
    shared: sum((r) => (r.debt.who === "both" ? r.monthly : 0)),
    total: sum((r) => r.monthly),
    /** Still being paid down, not in Bills, and no payment typed in yet. */
    missing: d.debts.filter((x) => !x.paid_in_full && !debtBill(x, d.bills) && !(x.planned || x.minimum)),
  };
}

/**
 * Each payday, per person. The five parts always add up to the take-home:
 *  - `toBills`: stays in Bills. Their share of the bills paid from the Bills account. No
 *    card payments.
 *  - `toSpending`: moves to Spending. Their share of the spending plan, plus their share of
 *    any bill paid from the Spending account (`billsInSpending` of it).
 *  - `toSavings`: moves to Savings, worked out from the Savings page (`savingsEach`).
 *  - `toLeft`: left over, for their personal account. Their card and loan payments
 *    (`toCards`, see `debtsByPerson`) come out of this; `leftAfterCards` is what remains.
 */
export function paydaySplit(d: FinData, p: FinPay) {
  const share = firstShare(d);
  const mine = p.person === P1 ? share : 1 - share;
  const perMonth = 12 / checksPerYear(p);
  const by = billsByPerson(d);
  const net = takeHome(p, d.paystubs).amount;
  const billsInSpending = round2(by.fromSpending[p.person] * perMonth);
  const toBills = round2((by[p.person] - by.fromSpending[p.person]) * perMonth);
  const toSpending = round2(planTotal(d.plan) * mine * perMonth + billsInSpending);
  // What's left after bills and spending. Savings takes what the Savings page plans for this
  // person (savingsEach), and the rest is left over (personal). Before the Savings page has
  // "what each of us puts in" (no contrib columns yet), it all goes to Savings as it used to.
  const free = round2(net - toBills - toSpending);
  const plan = savingsEach(d, p);
  const toSavings = plan ? plan.total : free;
  const toLeft = round2(free - toSavings);
  const toCards = round2(debtsByPerson(d)[p.person] * perMonth);
  return { net, toBills, toSpending, billsInSpending, toSavings, toLeft, toCards, leftAfterCards: round2(toLeft - toCards), free, savings: plan };
}

const isKind = (k: unknown): k is SendKind => SEND_KINDS.some(([v]) => v === k);

/**
 * A person's spots, tidied: the saved list, or (before they've saved one) the list made from
 * the older to-bills / to-savings amounts. Null when nothing is set.
 */
export function sendsOf(p: FinPay): PaySends | null {
  const raw = p.sends as { spots?: unknown; rest?: { label?: unknown; bank?: unknown; kind?: unknown } } | null | undefined;
  if (raw && Array.isArray(raw.spots)) {
    const spots = (raw.spots as Record<string, unknown>[])
      .filter((x) => x && Number.isFinite(Number(x.amount)))
      .map((x, i) => ({
        id: typeof x.id === "string" ? x.id : `s${i}`,
        label: typeof x.label === "string" ? x.label : "",
        amount: round2(Number(x.amount)),
        bank: typeof x.bank === "string" && x.bank ? x.bank : null,
        kind: isKind(x.kind) ? x.kind : "personal",
      }));
    const r = raw.rest ?? {};
    return {
      spots,
      rest: { label: typeof r.label === "string" ? r.label : "", bank: typeof r.bank === "string" && r.bank ? r.bank : null, kind: isKind(r.kind) ? r.kind : "personal" },
    };
  }
  if (p.send_bills == null && p.send_savings == null) return null;
  const spots: SendSpot[] = [{ id: "bills", label: "Our bills", amount: p.send_bills ?? 0, bank: p.bills_bank ?? null, kind: "bills" }];
  if ((p.send_savings ?? 0) > 0) spots.push({ id: "savings", label: "Our savings", amount: p.send_savings ?? 0, bank: p.savings_bank ?? null, kind: "savings" });
  return { spots, rest: { label: "Spending", bank: p.spending_bank ?? null, kind: "spending" } };
}

/** Which account each part of a paycheck goes to: a bank name and the last 4 at most. */
export type PlanAccounts = { bills: string; spending: string; savings: string; left: string };
export const PLAN_PARTS = ["bills", "spending", "savings", "left"] as const;

/**
 * The account each part of this person's payday plan is linked to (Paychecks → Accounts), kept
 * as `accounts` inside `fin_people.sends`. Until they save their own, it starts from the banks
 * typed into the old "What I send now" spots (that box is gone; its data stays in `sends`).
 * Bills, Spending and Savings are our joint accounts, so a blank one shows the other person's;
 * Left over is each person's own.
 */
export function planAccounts(p: FinPay, other?: FinPay): PlanAccounts {
  const own = (x: FinPay): PlanAccounts => {
    const raw = (x.sends as { accounts?: Record<string, unknown> } | null | undefined)?.accounts;
    if (raw && typeof raw === "object") {
      const get = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "");
      return { bills: get("bills"), spending: get("spending"), savings: get("savings"), left: get("left") };
    }
    const sends = sendsOf(x);
    const bank = (k: SendKind) => sends?.spots.find((s) => s.kind === k && s.bank)?.bank ?? "";
    return { bills: bank("bills"), spending: bank("spending"), savings: bank("savings"), left: bank("personal") || (sends?.rest.bank ?? "") };
  };
  const mine = own(p);
  const theirs = other ? own(other) : null;
  return {
    bills: mine.bills || theirs?.bills || "",
    spending: mine.spending || theirs?.spending || "",
    savings: mine.savings || theirs?.savings || "",
    left: mine.left,
  };
}

/** An account name may carry the last 4 digits, never a longer run (no full account numbers). */
export const accountNameOk = (name: string) => !/\d{5,}/.test(name.replace(/[\s-]/g, ""));

// ---------- Savings ----------

/** Once- and twice-a-year bills, and what to set aside each month so they never hit at once. */
export function yearlyBills(bills: FinBill[]) {
  const list = bills.filter((b) => b.active && isYearly(b));
  const perYear = round2(list.reduce((n, b) => n + b.amount * b.per_year, 0));
  return { list, perYear, perMonth: round2(perYear / 12) };
}

export function emergencyGoal(d: FinData, months?: number) {
  return round2(monthlyBills(d.bills) * (months ?? d.settings.emergency_months));
}

/** The month (YYYY-MM-01) a balance reaches a goal at a monthly pace, or null. */
export function reachBy(balance: number, goal: number, perMonth: number, today: string) {
  if (balance >= goal) return today;
  if (perMonth <= 0) return null;
  return monthRange(addMonthsISO(today, Math.ceil((goal - balance) / perMonth))).start;
}

/** What goes to Savings in a month from both paychecks (average). */
export function savingsPerMonth(d: FinData) {
  return round2(
    d.people.reduce((n, p) => n + paydaySplit(d, p).toSavings * (checksPerYear(p) / 12), 0),
  );
}

// ---------- Spending ----------

/**
 * The spending category an expense counts toward. Project expenses with no category of their
 * own count as Home projects; anything else not in the plan counts as Other.
 */
export function budgetCategory(e: Pick<Expense, "budget_category" | "card_id" | "category">, plan: FinPlan[]) {
  if (e.budget_category && plan.some((p) => p.category === e.budget_category)) return e.budget_category;
  if (e.budget_category) return e.budget_category;
  if (e.card_id) return "Home projects";
  if (plan.some((p) => p.category === e.category)) return e.category;
  return "Other";
}

/** Plan vs actual for one month, one row per category (plan categories first, then extras). */
export function spendingByCategory(expenses: Expense[], plan: FinPlan[], month: string) {
  const sums = new Map<string, number>();
  for (const e of expenses) {
    if (!e.spent_on.startsWith(month)) continue;
    const c = budgetCategory(e, plan);
    sums.set(c, (sums.get(c) ?? 0) + e.amount);
  }
  const rows = [...plan].sort((a, b) => a.position - b.position).map((p) => ({ category: p.category, color: p.color, plan: p.monthly, actual: round2(sums.get(p.category) ?? 0) }));
  for (const [c, n] of sums) if (!rows.some((r) => r.category === c)) rows.push({ category: c, color: tokens.mocha.subtle, plan: 0, actual: round2(n) });
  return rows.filter((r) => r.plan > 0 || r.actual > 0);
}

export const isPhotoOnServerOnly = (e: Pick<Expense, "receipt_removed_at" | "server_path">) => !!e.receipt_removed_at && !!e.server_path;

// ---------- Savings goals ----------

export const EVERY_LABEL: Record<GoalEvery, string> = { week: "a week", "2weeks": "every 2 weeks", month: "a month" };
const EVERY_PER_YEAR: Record<GoalEvery, number> = { week: 52, "2weeks": 26, month: 12 };

/** What goes into a goal each time (both of us together). */
export const goalEach = (g: Pick<FinSavings, "contrib_one" | "contrib_two">) => round2((g.contrib_one ?? 0) + (g.contrib_two ?? 0));
/** What goes into a goal in an average month. */
export const goalMonthly = (g: Pick<FinSavings, "contrib_one" | "contrib_two" | "contrib_every">) =>
  round2((goalEach(g) * EVERY_PER_YEAR[g.contrib_every ?? "month"]) / 12);
/** Everything planned for the goals in an average month. */
/**
 * What the Savings page plans for this person each payday: what they put into each goal and
 * what they put into the emergency fund, turned into a per-payday amount (so $40 every 2 weeks
 * is $20 a payday for someone paid weekly). Paychecks' Moves to Savings is this. Yearly bills
 * aren't in it: every bill, yearly ones included, is already in Stays in Bills as its monthly
 * amount, and counting the set-aside here too would count them twice.
 * Null before "what each of us puts in" exists (the accounts_freezer_stores migration).
 */
export function savingsEach(d: Pick<FinData, "savings">, p: FinPay) {
  if (!d.savings.some((x) => x.contrib_every !== undefined)) return null;
  const perPayday = 12 / checksPerYear(p);
  const put = (g: FinSavings) => (((p.person === P1 ? g.contrib_one : g.contrib_two) ?? 0) * EVERY_PER_YEAR[g.contrib_every ?? "month"]) / 12;
  const sum = (kind: FinSavings["kind"]) => d.savings.filter((g) => g.kind === kind).reduce((n, g) => n + put(g), 0);
  const goals = round2(sum("goal") * perPayday);
  const emergency = round2(sum("emergency") * perPayday);
  return { goals, emergency, total: round2(goals + emergency) };
}

export const goalsPerMonth = (savings: FinSavings[]) => round2(savings.filter((s) => s.kind === "goal").reduce((n, g) => n + goalMonthly(g), 0));

/** The day a goal is reached at this pace ("YYYY-MM-DD"), or null (no goal, nothing going in,
 *  or more than 30 years off). Today when it's already there. */
export function goalReachOn(g: FinSavings, today: string): string | null {
  if (!g.target) return null;
  const left = g.target - g.balance;
  if (left <= 0) return today;
  const each = goalEach(g);
  if (each <= 0) return null;
  const times = Math.ceil(left / each - 1e-9);
  const every = g.contrib_every ?? "month";
  if (times > EVERY_PER_YEAR[every] * 30) return null;
  return every === "month" ? addMonthsISO(today, times) : addDaysISO(today, times * (every === "week" ? 7 : 14));
}

// ---------- A loan and the bill that pays it ----------

/** The bill that pays this card or loan, when it's linked to one that's still there. */
export const debtBill = (d: Pick<FinDebt, "bill_id">, bills: FinBill[]) => (d.bill_id ? (bills.find((b) => b.id === d.bill_id) ?? null) : null);
/** What goes to it in a month: the linked bill's amount, else what's typed on it. */
export function debtPlanned(d: FinDebt, bills: FinBill[]): number {
  const bill = debtBill(d, bills);
  return bill ? round2(billMonthly(bill)) : d.planned || d.minimum || 0;
}
/** Its due day: the linked bill's when it has one, else its own. */
export const debtDueDay = (d: FinDebt, bills: FinBill[]) => debtBill(d, bills)?.due_day ?? d.due_day;

// ---------- Paid marks ----------

export const paidKey = (billId: string, dueOn: string) => `${billId}|${dueOn}`;

/** Bills paid by hand that came due in the last `back` days and aren't marked paid. */
export function unpaidByHand(bills: FinBill[], payments: FinBillPayment[], today: string, back = 21): BillDate[] {
  const paid = new Set(payments.map((p) => paidKey(p.bill_id, p.due_on)));
  return billDates(bills.filter((b) => b.active && !b.autopay), addDaysISO(today, -back), addDaysISO(today, -1)).filter((d) => !d.guessed && !paid.has(paidKey(d.bill.id, d.on)));
}

