"use client";

// Every number the Finance screens show, worked out once from the Finance store and the
// expenses (src/lib/finance-math.ts does the counting).
import { P2 } from "@/lib/people";
import { useMemo } from "react";
import { useFinance } from "@/lib/finance";
import { useStore } from "@/lib/store";
import { todayISO } from "@/lib/dates";
import {
  billsByPerson,
  billsCountdown,
  billsThisMonth,
  budgetCategory,
  debtsByPerson,
  emergencyGoal,
  goalMonthly,
  goalsPerMonth,
  monthRange,
  monthlyBills,
  paydaySplit,
  paydays,
  planTotal,
  savingsPerMonth,
  spendingByCategory,
  takeHome,
  yearlyBills,
  round2,
} from "@/lib/finance-math";
import type { Expense } from "@/lib/types";

export function useFinanceNumbers(month?: string) {
  const fin = useFinance();
  const { allExpenses, cards } = useStore();
  const today = todayISO();
  const monthIso = month ?? today.slice(0, 7);

  return useMemo(() => {
    const { start, end } = monthRange(`${monthIso}-01`);
    const pay = fin.people.map((p) => {
      const days = paydays(p, start, end);
      const net = takeHome(p, fin.paystubs);
      return { p, days, net, total: round2(days.length * net.amount), landed: round2(days.filter((d) => d <= today).length * net.amount) };
    });
    const moneyIn = round2(pay.reduce((n, x) => n + x.total, 0));
    const moneyInSoFar = round2(pay.reduce((n, x) => n + x.landed, 0));
    const checks = pay.reduce((n, x) => n + x.days.length, 0);
    const bills = billsThisMonth(fin.bills, monthIso === today.slice(0, 7) ? today : start);
    const plan = planTotal(fin.plan);
    // Card and loan payments that aren't already a bill: paid out of what's left over.
    const cardPay = debtsByPerson(fin);
    const spending = spendingByCategory(allExpenses, fin.plan, monthIso);
    const spent = round2(spending.reduce((n, r) => n + r.actual, 0));
    const unplanned = spending.filter((r) => r.actual > r.plan).map((r) => ({ ...r, over: round2(r.actual - r.plan) }));
    const monthBills = monthlyBills(fin.bills);
    const emergency = fin.savings.find((s) => s.kind === "emergency") ?? null;
    const yearlyGoal = fin.savings.find((s) => s.kind === "yearly") ?? null;
    const yearly = yearlyBills(fin.bills);
    const savingsMonth = savingsPerMonth(fin);
    // What's planned for the goals (flooring and the like) comes out of the Savings part too.
    const goalsMonth = goalsPerMonth(fin.savings);
    // Once the Savings page has "what each of us puts in", the emergency fund is planned at
    // what's set for it. Before that it got what was left of the Savings part.
    const putIn = fin.savings.some((x) => x.contrib_every !== undefined);
    const emergencyMonth = putIn ? (emergency ? goalMonthly(emergency) : 0) : round2(Math.max(0, savingsMonth - yearly.perMonth - goalsMonth));
    // Left over this month is the same number as Left over on Paychecks, added up over this
    // month's paydays: what's left for our personal accounts after each paycheck's bills,
    // spending and Savings parts. Bills count at their monthly amount here (what each paycheck
    // sets aside), so a yearly bill coming due doesn't swing it. Card and loan payments come
    // out of it (leftAfterCards). Before the Savings page has "what each of us puts in" it's
    // the old number: money in, less this month's bills and the spending plan.
    const split = pay.map((x) => ({ n: x.days.length, s: paydaySplit(fin, x.p) }));
    const setAside = round2(split.reduce((t, x) => t + x.n * (x.s.toBills + x.s.toSpending), 0));
    const toSavings = putIn ? round2(split.reduce((t, x) => t + x.n * x.s.toSavings, 0)) : 0;
    const leftOver = putIn ? round2(split.reduce((t, x) => t + x.n * x.s.toLeft, 0)) : round2(moneyIn - bills.total - plan);
    const leftAfterCards = round2(leftOver - cardPay.total);
    const goal = emergencyGoal(fin);
    const covered = monthBills ? (emergency?.balance ?? 0) / monthBills : 0;
    const countdown = billsCountdown(fin.bills, today);
    const people = billsByPerson(fin);
    const categoryOf = (e: Expense) => budgetCategory(e, fin.plan);
    const colorOf = (c: string) => fin.plan.find((p) => p.category === c)?.color ?? "var(--subtle)";
    const visible = new Set(cards.map((c) => c.id));
    // Masked: expenses on the other person's private projects (only the amount, day and who
    // paid come through), and for the other person, expenses on owner-only projects.
    const privateIds = new Set(
      allExpenses.filter((e) => e.hidden || (fin.me === P2 && e.card_id && !visible.has(e.card_id))).map((e) => e.id),
    );
    return {
      fin,
      today,
      month: monthIso,
      pay,
      moneyIn,
      moneyInSoFar,
      checks,
      bills,
      plan,
      leftOver,
      leftAfterCards,
      setAside,
      toSavings,
      cardPay,
      spending,
      spent,
      unplanned,
      monthBills,
      emergency,
      yearlyGoal,
      yearly,
      savingsMonth,
      emergencyMonth,
      goalsMonth,
      goal,
      covered,
      countdown,
      people,
      categoryOf,
      colorOf,
      privateIds,
      expenses: allExpenses,
    };
  }, [fin, allExpenses, cards, monthIso, today]);
}

export const monthName = (month: string, opts: Intl.DateTimeFormatOptions = { month: "long" }) =>
  new Date(`${month}-01T12:00:00`).toLocaleDateString("en-US", opts);

export const dayLabel = (iso: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", opts);
