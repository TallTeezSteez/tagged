// Server only (no "use client"): Finance for the API routes. Who's asking (a logged-in the owner
// or the other person, or the home server with its key), loading Finance, and writing the Excel copy.
import { NAME1, NAME2, P1, P2, TIME_ZONE, fromDb } from "@/lib/people";
import type { SupabaseClient } from "@supabase/supabase-js";
import ExcelJS from "exceljs";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createServerClient } from "@/lib/supabase/server";
import {
  billMonthly,
  billsByPerson,
  budgetCategory,
  checksPerYear,
  emergencyGoal,
  frequencyLabel,
  grossPerCheck,
  monthlyBills,
  paydaySplit,
  planTotal,
  round2,
  spendingByCategory,
  takeHome,
  yearlyBills,
  type FinData,
} from "@/lib/finance-math";
import type { Expense } from "@/lib/types";

/**
 * The Supabase client to use for a Finance request: the home server's key (checked by the
 * database) gets the admin client; otherwise the logged-in session (row level security keeps
 * anyone but the two people out). Null when neither.
 */
export async function financeClient(request: Request, key?: string | null): Promise<{ db: SupabaseClient; server: boolean } | null> {
  const k = key ?? new URL(request.url).searchParams.get("key");
  if (k) {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("finance_sync_ok", { p_token: k });
    if (error) console.error("finance_sync_ok failed", error);
    return data === true ? { db: admin, server: true } : null;
  }
  const db = await createServerClient();
  const { data } = await db.auth.getClaims();
  if (!data?.claims) return null;
  const { data: member } = await db.rpc("is_finance_member");
  return member === true ? { db, server: false } : null;
}

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

type CardRow = { id: string; title: string; assignee: string | null; private_to?: string | null };

export async function loadFinance(db: SupabaseClient): Promise<{ data: FinData; expenses: Expense[]; cards: CardRow[] } | null> {
  const [settings, people, paystubs, bills, plan, debts, savings, log, expenses, cards, stubs] = await Promise.all([
    db.from("fin_settings").select("*").maybeSingle(),
    db.from("fin_people").select("*"),
    db.from("fin_paystubs").select("*").order("paid_on", { ascending: false }),
    db.from("fin_bills").select("*").order("position"),
    db.from("fin_plan").select("*").order("position"),
    db.from("fin_debts").select("*").order("position"),
    db.from("fin_savings").select("*").order("position"),
    db.from("fin_balance_log").select("*").order("noted_at", { ascending: false }).limit(200),
    db.from("expenses").select("*").order("spent_on", { ascending: false }),
    db.from("cards").select("*"),
    // With the login: the other person's private-project expenses, masked (none for the key's
    // admin read, which sees them all and masks them below).
    db.rpc("private_expense_stubs"),
  ]);
  if (settings.error || !settings.data) return null;
  return {
    data: {
      settings: { ...fromDb(settings.data), bills_balance: n(settings.data.bills_balance) },
      people: (people.data ?? []).map((p) => ({ ...p, annual_salary: n(p.annual_salary), hourly_rate: n(p.hourly_rate), hours_per_check: n(p.hours_per_check), take_home: n(p.take_home), est_pct: n(p.est_pct) })),
      paystubs: (paystubs.data ?? []).map((s) => ({ ...s, gross: n(s.gross), take_home: Number(s.take_home) })),
      bills: (bills.data ?? []).map((b) => ({ ...b, amount: Number(b.amount), per_year: Number(b.per_year) })),
      plan: (plan.data ?? []).map((p) => ({ ...p, monthly: Number(p.monthly) })),
      debts: (debts.data ?? []).map((d) => ({ ...d, balance: n(d.balance), apr: n(d.apr), apr_after: n(d.apr_after), minimum: n(d.minimum), planned: n(d.planned) })),
      savings: (savings.data ?? []).map(fromDb).map((s) => ({ ...s, balance: Number(s.balance), target: n(s.target) })),
      log: (log.data ?? []).map((l) => ({ ...l, balance: Number(l.balance) })),
    },
    expenses: [
      ...((expenses.data ?? []).map((e) => ({ ...e, amount: Number(e.amount) })) as Expense[]),
      ...((stubs.error ? [] : stubs.data ?? []) as Pick<Expense, "id" | "amount" | "spent_on" | "paid_by" | "created_at">[]).map(
        (e): Expense => ({ ...e, amount: Number(e.amount), card_id: null, store: "", category: "Other", budget_category: "Other", note: "", receipt_path: null, hidden: true }),
      ),
    ],
    cards: (cards.data ?? []) as CardRow[],
  };
}

const MONEY = '"$"#,##0.00';

/** The read-only Excel copy: Summary, Bills, Spending plan, Expenses, Cards & Debts, Savings, Paychecks. */
export async function buildWorkbook(f: NonNullable<Awaited<ReturnType<typeof loadFinance>>>, today: string) {
  const { data, expenses, cards } = f;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Tagged";
  wb.created = new Date();
  const header = (ws: ExcelJS.Worksheet) => {
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
  };
  const money = (ws: ExcelJS.Worksheet, ...cols: string[]) => cols.forEach((c) => (ws.getColumn(c).numFmt = MONEY));

  // Summary
  const month = today.slice(0, 7);
  const people = billsByPerson(data);
  const yearly = yearlyBills(data.bills);
  const s = wb.addWorksheet("Summary");
  s.columns = [
    { header: "What", key: "what", width: 36 },
    { header: "Amount", key: "amount", width: 16 },
  ];
  header(s);
  const take = (p: string) => {
    const x = data.people.find((q) => q.person === p);
    return x ? round2((takeHome(x, data.paystubs).amount * checksPerYear(x)) / 12) : 0;
  };
  s.addRows([
    { what: `Made by Tagged on ${today}. Read-only: change things in Tagged.`, amount: null },
    { what: `Take-home a month, ${NAME1} (average)`, amount: take(P1) },
    { what: `Take-home a month, ${NAME2} (average)`, amount: take(P2) },
    { what: "Bills a month (average)", amount: monthlyBills(data.bills) },
    { what: `${NAME1} pays a month (split ${Math.round(people.share * 100)}%)`, amount: people[P1] },
    { what: `${NAME2} pays a month (split ${100 - Math.round(people.share * 100)}%)`, amount: people[P2] },
    { what: "Spending plan a month", amount: planTotal(data.plan) },
    { what: "Yearly bills set-aside a month", amount: yearly.perMonth },
    { what: `Emergency fund goal (${data.settings.emergency_months} months)`, amount: emergencyGoal(data) },
    ...data.savings.map((x) => ({ what: `Savings: ${x.name}`, amount: x.balance })),
    { what: "Bills checking (last typed in)", amount: data.settings.bills_balance },
  ]);
  money(s, "amount");

  // Bills
  const b = wb.addWorksheet("Bills");
  b.columns = [
    { header: "Bill", key: "name", width: 34 },
    { header: "Who", key: "who", width: 8 },
    { header: "Category", key: "category", width: 15 },
    { header: "Each payment", key: "amount", width: 14 },
    { header: "Payments a year", key: "per_year", width: 10 },
    { header: "How often", key: "freq", width: 16 },
    { header: "Monthly", key: "monthly", width: 12 },
    { header: "Due day", key: "due_day", width: 9 },
    { header: "Next due", key: "next_due", width: 12 },
    { header: "Account", key: "account", width: 10 },
    { header: "Autopay", key: "autopay", width: 9 },
    { header: "Auto-delivery", key: "delivery", width: 12 },
    { header: "Active", key: "active", width: 8 },
    { header: "Website", key: "link", width: 30 },
    { header: "Notes", key: "notes", width: 40 },
  ];
  header(b);
  for (const x of data.bills)
    b.addRow({
      ...x,
      who: x.who === "both" ? "Both" : x.who === P1 ? NAME1 : NAME2,
      freq: frequencyLabel(x.per_year),
      monthly: round2(billMonthly(x)),
      account: x.account === "bills" ? "Bills" : "Spending",
      autopay: x.autopay ? "Yes" : "No",
      delivery: x.auto_delivery ? "Yes" : "",
      active: x.active ? "Yes" : "No",
      link: x.link ?? "",
    });
  money(b, "amount", "monthly");

  // Spending plan vs this month
  const p = wb.addWorksheet("Spending plan");
  p.columns = [
    { header: "Category", key: "category", width: 20 },
    { header: "Plan a month", key: "plan", width: 14 },
    { header: `Spent ${month}`, key: "actual", width: 14 },
    { header: "Left (or over)", key: "left", width: 14 },
  ];
  header(p);
  for (const r of spendingByCategory(expenses, data.plan, month)) p.addRow({ ...r, left: round2(r.plan - r.actual) });
  money(p, "plan", "actual", "left");

  // Expenses (owner-only projects show as "Private project" in the other person's copy only; this file is shared, so
  // it keeps the project name off for those too).
  const e = wb.addWorksheet("Expenses");
  e.columns = [
    { header: "Date", key: "spent_on", width: 12 },
    { header: "Store", key: "store", width: 24 },
    { header: "Amount", key: "amount", width: 12 },
    { header: "Category", key: "category", width: 16 },
    { header: "Paid by", key: "paid_by", width: 9 },
    { header: "Project", key: "project", width: 28 },
    { header: "Note", key: "note", width: 36 },
    { header: "Business write-off", key: "business", width: 18 },
    { header: "Receipt on home server", key: "server_path", width: 26 },
  ];
  header(e);
  for (const x of expenses) {
    const card = cards.find((c) => c.id === x.card_id);
    // The file lands in the shared OneDrive folder, so owner-only and private projects'
    // expenses show only the amount, day and who paid. A private one counts in Other.
    const secret = x.hidden || !!card?.private_to;
    const priv = secret || card?.assignee === P1;
    e.addRow({
      spent_on: x.spent_on,
      store: priv ? "Private project" : x.store,
      amount: x.amount,
      category: secret ? "Other" : budgetCategory(x, data.plan),
      paid_by: x.paid_by === P1 ? NAME1 : x.paid_by === P2 ? NAME2 : "",
      project: priv ? "" : card?.title ?? "",
      note: priv ? "" : x.note,
      business: x.business ? x.business_name || "Yes" : "",
      server_path: x.server_path ?? "",
    });
  }
  money(e, "amount");

  // Cards & Debts
  const d = wb.addWorksheet("Cards & Debts");
  d.columns = [
    { header: "Card or loan", key: "name", width: 30 },
    { header: "Kind", key: "kind", width: 8 },
    { header: "Balance", key: "balance", width: 13 },
    { header: "Rate %", key: "apr", width: 9 },
    { header: "Promo ends", key: "promo_until", width: 12 },
    { header: "Minimum", key: "minimum", width: 12 },
    { header: "Planned", key: "planned", width: 12 },
    { header: "Due day", key: "due_day", width: 9 },
    { header: "Paid in full", key: "full", width: 11 },
  ];
  header(d);
  for (const x of data.debts) d.addRow({ ...x, kind: x.kind === "card" ? "Card" : "Loan", full: x.paid_in_full ? "Yes" : "" });
  money(d, "balance", "minimum", "planned");

  // Savings
  const v = wb.addWorksheet("Savings");
  v.columns = [
    { header: "Savings", key: "name", width: 24 },
    { header: "Balance", key: "balance", width: 13 },
    { header: "Goal", key: "target", width: 13 },
  ];
  header(v);
  for (const x of data.savings) v.addRow({ ...x, target: x.kind === "emergency" ? emergencyGoal(data) : x.kind === "yearly" ? yearly.perYear : x.target });
  money(v, "balance", "target");

  // Paychecks
  const k = wb.addWorksheet("Paychecks");
  k.columns = [
    { header: "Who", key: "who", width: 8 },
    { header: "How often", key: "freq", width: 12 },
    { header: "Before taxes", key: "gross", width: 13 },
    { header: "Take-home", key: "net", width: 13 },
    { header: "From paystub", key: "real", width: 12 },
    { header: "To Bills", key: "bills", width: 12 },
    { header: "To Spending", key: "spending", width: 12 },
    { header: "To Savings", key: "savings", width: 12 },
    { header: "Left over", key: "left", width: 12 },
    { header: "Cards (from left over)", key: "cards", width: 20 },
  ];
  header(k);
  for (const x of data.people) {
    const th = takeHome(x, data.paystubs);
    const split = paydaySplit(data, x);
    k.addRow({ who: x.person === P1 ? NAME1 : NAME2, freq: x.frequency === "weekly" ? "Weekly" : "Every 2 weeks", gross: grossPerCheck(x), net: th.amount, real: th.real ? "Yes" : "Estimate", bills: split.toBills, spending: split.toSpending, savings: split.toSavings, left: split.toLeft, cards: split.toCards });
  }
  money(k, "gross", "net", "bills", "spending", "savings", "left", "cards");

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Today in Mountain time, "YYYY-MM-DD". */
export function mountainToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
