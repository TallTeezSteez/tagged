"use client";

// Finance: its own small store, like the Work board's. Its tables (fin_*)
// are locked to the two people by row level security (is_finance_member()), so anyone else
// gets no rows and Finance stays hidden for them. Until the finance migration is applied
// the first query errors and Finance stays hidden too.
import { P1, fromDb, toDb } from "@/lib/people";
import tokens from "../../theme/tokens.json";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { keepUnchanged } from "@/lib/keep-unchanged";
import { changedFields, createGate, liveTables } from "@/lib/live-sync";
import { notify } from "@/lib/notice";
import { personForUser } from "@/lib/files";
import type { FinBalanceLog, FinBill, FinBillPayment, FinData, FinDebt, FinPay, FinPaystub, FinPerson, FinPlan, FinSavings, FinSettings } from "@/lib/finance-math";

const TABLES = ["fin_settings", "fin_people", "fin_paystubs", "fin_bills", "fin_plan", "fin_debts", "fin_savings", "fin_balance_log"] as const;
// From the accounts_freezer_stores migration. On its own live channel and loaded on its own,
// so Finance works the same before it's applied (the Paid marks just stay hidden).
const EXTRA_TABLES = ["fin_bill_payments"] as const;
type Table = (typeof TABLES)[number];

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

type Finance = FinData & {
  /** True once Finance loaded for one of us (migration applied, logged in as either person). */
  ready: boolean;
  loading: boolean;
  me: FinPerson | null;
  actions: ReturnType<typeof makeActions>;
};

const EMPTY: FinData = {
  settings: { id: 1, split_mode: "pay", split_one: 60, emergency_months: 3, keep_months: 12, server_base_url: null, bills_balance: null, bills_balance_at: null, bills_balance_by: null },
  people: [],
  paystubs: [],
  bills: [],
  plan: [],
  debts: [],
  savings: [],
  log: [],
};

const Ctx = createContext<Finance | null>(null);

export function FinanceProvider({ children, preview }: { children: React.ReactNode; /** Fake data for the local preview page: nothing loads or saves. */ preview?: FinData }) {
  const [state, setState] = useState<{ data: FinData; ready: boolean; loading: boolean; me: FinPerson | null }>({ data: preview ?? EMPTY, ready: !!preview, loading: !preview, me: preview ? P1 : null });
  // Created once (like the shared store's engine): it holds the latest data so actions can
  // read it right after an edit.
  const [engine] = useState(() => createEngine(setState));

  useEffect(() => {
    if (preview) return;
    const { supabase, reload } = engine;
    const first = setTimeout(reload, 0);
    // Live: only the tables that changed are loaded again, and everything is caught up after
    // the connection drops and comes back (src/lib/live-sync.ts).
    const stop = liveTables(supabase, "finance", TABLES, (changed) => reload(changed));
    const stopExtras = liveTables(supabase, "finance-extras", EXTRA_TABLES, () => engine.reloadPayments());
    return () => {
      clearTimeout(first);
      stop();
      stopExtras();
    };
  }, [engine, preview]);

  const value = useMemo(() => ({ ...state.data, ready: state.ready, loading: state.loading, me: state.me, actions: engine.actions }), [state, engine]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

type Publish = React.Dispatch<React.SetStateAction<{ data: FinData; ready: boolean; loading: boolean; me: FinPerson | null }>>;

function createEngine(publish: Publish) {
  const supabase = createClient();
  let current = EMPTY;
  const gate = createGate();

  /** One table's rows, as the part of FinData they fill. Ties in `position` (both of us adding
   *  at the same moment) are broken by id, so the order is the same on every device. */
  async function load(table: Table): Promise<{ error: unknown; part: Partial<FinData> | null }> {
    switch (table) {
      case "fin_settings": {
        const r = await supabase.from("fin_settings").select("*").maybeSingle();
        return { error: r.error, part: r.data ? { settings: { ...fromDb(r.data as FinSettings), bills_balance: num(r.data.bills_balance), ...(r.data.spending_balance === undefined ? {} : { spending_balance: num(r.data.spending_balance) }) } } : null };
      }
      case "fin_people": {
        const r = await supabase.from("fin_people").select("*");
        const people = (r.data ?? []).map((p) => ({
          ...p,
          annual_salary: num(p.annual_salary),
          hourly_rate: num(p.hourly_rate),
          hours_per_check: num(p.hours_per_check),
          take_home: num(p.take_home),
          est_pct: num(p.est_pct),
          // From the payday_sends migration; left undefined before it's applied.
          ...(p.send_bills === undefined ? {} : { send_bills: num(p.send_bills), send_savings: num(p.send_savings) }),
        })) as FinPay[];
        return { error: r.error, part: { people } };
      }
      case "fin_paystubs": {
        const r = await supabase.from("fin_paystubs").select("*").order("paid_on", { ascending: false }).order("id");
        return { error: r.error, part: { paystubs: (r.data ?? []).map((s) => ({ ...s, gross: num(s.gross), take_home: Number(s.take_home) })) as FinPaystub[] } };
      }
      case "fin_bills": {
        const r = await supabase.from("fin_bills").select("*").order("position").order("id");
        return { error: r.error, part: { bills: (r.data ?? []).map((b) => ({ ...b, amount: Number(b.amount), per_year: Number(b.per_year) })) as FinBill[] } };
      }
      case "fin_plan": {
        const r = await supabase.from("fin_plan").select("*").order("position").order("id");
        return { error: r.error, part: { plan: (r.data ?? []).map((p) => ({ ...p, monthly: Number(p.monthly) })) as FinPlan[] } };
      }
      case "fin_debts": {
        const r = await supabase.from("fin_debts").select("*").order("position").order("id");
        const debts = (r.data ?? []).map((d) => ({
          ...d,
          balance: num(d.balance),
          apr: num(d.apr),
          apr_after: num(d.apr_after),
          minimum: num(d.minimum),
          planned: num(d.planned),
        })) as FinDebt[];
        return { error: r.error, part: { debts } };
      }
      case "fin_savings": {
        const r = await supabase.from("fin_savings").select("*").order("position").order("id");
        return { error: r.error, part: { savings: (r.data ?? []).map(fromDb).map((s) => ({ ...s, balance: Number(s.balance), target: num(s.target), ...(s.contrib_every === undefined ? {} : { contrib_one: num(s.contrib_one), contrib_two: num(s.contrib_two) }) })) as FinSavings[] } };
      }
      case "fin_balance_log": {
        const r = await supabase.from("fin_balance_log").select("*").order("noted_at", { ascending: false }).limit(200);
        return { error: r.error, part: { log: (r.data ?? []).map((l) => ({ ...l, balance: Number(l.balance) })) as FinBalanceLog[] } };
      }
    }
  }

  /** Loads these tables (all of them by default) and shows them. */
  async function reload(tables: readonly Table[] = TABLES) {
    // Until everything has loaded once, a part load isn't enough.
    if (current === EMPTY) tables = TABLES;
    const ticket = gate.begin(tables);
    const { data: session } = await supabase.auth.getSession();
    const me = personForUser(session.session?.user.id ?? "");
    const loaded = await Promise.all(tables.map(load));
    // A save went out while this was loading: the answer may be from before it. Load again
    // rather than flash the old value back on screen.
    if (gate.stale(ticket)) {
      setTimeout(() => reload(tables), 200);
      return;
    }
    // Not applied yet, or not one of us: Finance stays hidden.
    const settingsAt = tables.indexOf("fin_settings");
    if (settingsAt >= 0 && (loaded[settingsAt].error || !loaded[settingsAt].part)) {
      // A blip on a later reload keeps what's on screen; only the first load decides.
      if (current === EMPTY) publish((s) => ({ ...s, ready: false, loading: false, me }));
      return;
    }
    // Only the tables no newer load has asked for since (a slow answer never beats a newer one).
    const keep = new Set(gate.current(ticket, tables));
    let next = current;
    tables.forEach((table, i) => {
      const { error, part } = loaded[i];
      if (keep.has(table) && !error && part) next = { ...next, ...part };
    });
    current = keepUnchanged(current, next);
    const data = current;
    publish({ data, ready: true, loading: false, me });
    if (tables === TABLES) void reloadPayments();
  }

  /** The Paid marks. A missing table (migration not applied) just leaves them off. */
  let paymentLoads = 0;
  async function reloadPayments() {
    if (current === EMPTY) return;
    const mine = ++paymentLoads;
    const ticket = gate.begin(EXTRA_TABLES);
    const r = await supabase.from("fin_bill_payments").select("bill_id, due_on, paid_on, paid_by").order("due_on", { ascending: false }).limit(600);
    if (r.error || mine !== paymentLoads) return;
    if (gate.stale(ticket)) {
      setTimeout(reloadPayments, 200);
      return;
    }
    current = keepUnchanged(current, { ...current, payments: (r.data ?? []) as FinBillPayment[] });
    const data = current;
    publish((s) => ({ ...s, data }));
  }

  const set: Set = (change) => {
    current = change(current);
    const data = current;
    publish((s) => ({ ...s, data }));
  };
  const actions = makeActions(supabase, set, () => reload(), () => current, gate);
  return { supabase, reload, reloadPayments, actions };
}

export function useFinance() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useFinance needs FinanceProvider");
  return v;
}

/** True when Finance is there for this login (for menu links). */
export function useFinanceReady() {
  return useContext(Ctx)?.ready ?? false;
}

type Set = (change: (d: FinData) => FinData) => void;
type Supabase = ReturnType<typeof createClient>;

/** A save that changed nothing because the row is gone (the other person deleted it). */
const GONE = { gone: true };

function makeActions(supabase: Supabase, set: Set, reload: () => Promise<void>, get: () => FinData, gate: ReturnType<typeof createGate>) {
  /** Shows the change right away, saves it, and reloads if saving failed. */
  async function save(change: (d: FinData) => FinData, write: () => PromiseLike<{ error: unknown }>) {
    set(change);
    const { error } = await gate.saving(write);
    if (error) {
      if (error !== GONE) console.error(error);
      notify(error === GONE ? "That was deleted on another device, so the change wasn't saved." : "That didn't save. Check your connection and try again.", "err");
      await reload();
      return false;
    }
    return true;
  }
  const listKey = { fin_bills: "bills", fin_plan: "plan", fin_debts: "debts", fin_savings: "savings", fin_paystubs: "paystubs" } as const;
  type ListTable = keyof typeof listKey;

  /** A new row. */
  function insertRow<T extends { id: string }>(table: ListTable, row: T) {
    const key = listKey[table];
    return save(
      (d) => ({ ...d, [key]: [...(d[key] as unknown as T[]), row] }),
      () => supabase.from(table).insert(toDb(row)),
    );
  }
  /** Changes only these fields of a row, so whatever the other person changed on it meanwhile
   *  stays. Nothing is saved (and nothing comes back) if the row was deleted. */
  function patchRow<T extends { id: string }>(table: ListTable, id: string, patch: Partial<T>) {
    if (!Object.keys(patch).length) return Promise.resolve(true);
    const key = listKey[table];
    return save(
      (d) => ({ ...d, [key]: (d[key] as unknown as T[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) }),
      async () => {
        const res = await supabase.from(table).update(toDb(patch) as Record<string, unknown>).eq("id", id).select("id");
        return { error: res.error ?? (res.data?.length ? null : GONE) };
      },
    );
  }
  function deleteRow(table: ListTable, id: string) {
    const key = listKey[table];
    return save(
      (d) => ({ ...d, [key]: (d[key] as unknown as { id: string }[]).filter((x) => x.id !== id) }),
      () => supabase.from(table).delete().eq("id", id),
    );
  }
  const nextPosition = (list: { position: number }[]) => (list.length ? Math.max(...list.map((x) => x.position)) + 1 : 1);

  return {
    reload,
    updateSettings(patch: Partial<FinSettings>) {
      return save(
        (d) => ({ ...d, settings: { ...d.settings, ...patch } }),
        () => supabase.from("fin_settings").update({ ...toDb(patch), updated_at: new Date().toISOString() }).eq("id", 1),
      );
    },
    updatePay(person: FinPerson, patch: Partial<FinPay>) {
      return save(
        (d) => ({ ...d, people: d.people.map((p) => (p.person === person ? { ...p, ...patch } : p)) }),
        () => supabase.from("fin_people").update(patch).eq("person", person),
      );
    },
    addPaystub(stub: Omit<FinPaystub, "id" | "created_at">) {
      return insertRow("fin_paystubs", { ...stub, id: crypto.randomUUID(), created_at: new Date().toISOString() });
    },
    deletePaystub: (id: string) => deleteRow("fin_paystubs", id),

    /**
     * Adds a bill, or changes one. For a change, pass `base`: the bill as it was when the
     * editor opened. Only the fields that differ from it are saved, so an edit the other
     * person made to the same bill meanwhile isn't undone.
     */
    saveBill(bill: Partial<Omit<FinBill, "id">> & Pick<FinBill, "name" | "amount">, base?: FinBill | null) {
      if (base) return patchRow<FinBill>("fin_bills", base.id, changedFields(base, bill));
      const row: FinBill = {
        id: crypto.randomUUID(),
        who: "both",
        category: "Other",
        per_year: 12,
        due_day: null,
        next_due: null,
        account: "bills",
        autopay: true,
        auto_delivery: false,
        link: null,
        active: true,
        notes: "",
        position: nextPosition(get().bills),
        created_at: new Date().toISOString(),
        ...bill,
      };
      return insertRow("fin_bills", row);
    },
    deleteBill: (id: string) => deleteRow("fin_bills", id),

    /** A new spending plan category. */
    addPlan(row: Pick<FinPlan, "category" | "monthly"> & Partial<Pick<FinPlan, "color">>) {
      const full: FinPlan = { id: crypto.randomUUID(), color: tokens.mocha.subtle, position: nextPosition(get().plan), ...row };
      return insertRow("fin_plan", full);
    },
    /** A plan category's monthly amount (only that, so nothing else on it is touched). */
    setPlanMonthly: (id: string, monthly: number) => patchRow<FinPlan>("fin_plan", id, { monthly }),
    deletePlan: (id: string) => deleteRow("fin_plan", id),

    /** Adds a card or loan, or changes one (pass `base`, like saveBill). */
    saveDebt(debt: Partial<Omit<FinDebt, "id">> & Pick<FinDebt, "name">, base?: FinDebt | null) {
      if (base) return patchRow<FinDebt>("fin_debts", base.id, changedFields(base, debt));
      const row: FinDebt = {
        id: crypto.randomUUID(),
        kind: "card",
        who: "both",
        balance: null,
        apr: null,
        promo_until: null,
        apr_after: null,
        minimum: null,
        planned: null,
        due_day: null,
        paid_in_full: false,
        notes: "",
        position: nextPosition(get().debts),
        created_at: new Date().toISOString(),
        ...debt,
      };
      return insertRow("fin_debts", row);
    },
    deleteDebt: (id: string) => deleteRow("fin_debts", id),

    /** Adds a savings goal, or changes one's name or target (pass `base`). Its balance is
     *  changed with setSavingsBalance, which keeps the history. */
    saveGoal(goal: Pick<FinSavings, "name"> & Partial<Pick<FinSavings, "target" | "balance" | "contrib_one" | "contrib_two" | "contrib_every">>, base?: FinSavings | null) {
      const at = new Date().toISOString();
      if (base) {
        const { balance: _balance, ...fields } = goal;
        void _balance;
        const patch = changedFields(base, { ...fields, target: goal.target ?? null });
        return patchRow<FinSavings>("fin_savings", base.id, Object.keys(patch).length ? { ...patch, updated_at: at } : patch);
      }
      const row: FinSavings = { id: crypto.randomUUID(), kind: "goal", balance: 0, target: null, position: nextPosition(get().savings), ...goal, updated_at: at };
      return insertRow("fin_savings", row);
    },
    deleteGoal: (id: string) => deleteRow("fin_savings", id),

    /** A new typed-in balance for a savings goal (logged for the history). */
    async setSavingsBalance(id: string, balance: number, by: FinPerson | null) {
      const entry: FinBalanceLog = { id: crypto.randomUUID(), savings_id: id, account: "savings", balance, noted_by: by, noted_at: new Date().toISOString() };
      const ok = await save(
        (d) => ({ ...d, savings: d.savings.map((s) => (s.id === id ? { ...s, balance, updated_at: entry.noted_at } : s)), log: [entry, ...d.log] }),
        async () => {
          const res = await supabase.from("fin_savings").update({ balance, updated_at: entry.noted_at }).eq("id", id).select("id");
          return { error: res.error ?? (res.data?.length ? null : GONE) };
        },
      );
      if (ok) {
        const { error } = await gate.saving(() => supabase.from("fin_balance_log").insert(entry));
        if (error) console.error(error);
      }
    },
    /** Adds money to a savings goal (or takes it out, with a minus amount). The database does
     *  the adding, so two of us adding at the same moment both count. */
    async addToSavings(id: string, amount: number, by: FinPerson | null) {
      const before = get().savings.find((s) => s.id === id);
      if (!before || !amount) return false;
      const at = new Date().toISOString();
      const balance = Math.round((before.balance + amount) * 100) / 100;
      const entry: FinBalanceLog = { id: crypto.randomUUID(), savings_id: id, account: "savings", balance, noted_by: by, noted_at: at };
      return save(
        (d) => ({ ...d, savings: d.savings.map((s) => (s.id === id ? { ...s, balance, updated_at: at } : s)), log: [entry, ...d.log] }),
        async () => {
          const res = await supabase.rpc("fin_savings_add", { p_id: id, p_amount: amount, p_by: by });
          return { error: res.error ?? (res.data === null ? GONE : null) };
        },
      );
    },
    /** The Spending account's balance, typed in from the Capital One app. */
    setSpendingBalance(balance: number, by: FinPerson | null) {
      const at = new Date().toISOString();
      return save(
        (d) => ({ ...d, settings: { ...d.settings, spending_balance: balance, spending_balance_at: at, spending_balance_by: by } }),
        () => supabase.from("fin_settings").update({ spending_balance: balance, spending_balance_at: at, spending_balance_by: by }).eq("id", 1),
      );
    },
    /** Marks a bill paid for one due date, or takes the mark back off. */
    setPaid(billId: string, dueOn: string, paid: boolean, by: FinPerson | null) {
      const today = new Date();
      const paidOn = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
      const row: FinBillPayment = { bill_id: billId, due_on: dueOn, paid_on: paidOn, paid_by: by };
      const others = (d: FinData) => (d.payments ?? []).filter((p) => !(p.bill_id === billId && p.due_on === dueOn));
      return save(
        (d) => ({ ...d, payments: paid ? [row, ...others(d)] : others(d) }),
        () =>
          paid
            ? supabase.from("fin_bill_payments").upsert(row, { onConflict: "bill_id,due_on" })
            : supabase.from("fin_bill_payments").delete().eq("bill_id", billId).eq("due_on", dueOn),
      );
    },
    /** The Bills checking balance, typed in from the Capital One app. */
    async setBillsBalance(balance: number, by: FinPerson | null) {
      const at = new Date().toISOString();
      const ok = await save(
        (d) => ({ ...d, settings: { ...d.settings, bills_balance: balance, bills_balance_at: at, bills_balance_by: by } }),
        () => supabase.from("fin_settings").update({ bills_balance: balance, bills_balance_at: at, bills_balance_by: by }).eq("id", 1),
      );
      if (ok) {
        const { error } = await gate.saving(() => supabase.from("fin_balance_log").insert({ id: crypto.randomUUID(), savings_id: null, account: "bills", balance, noted_by: by, noted_at: at }));
        if (error) console.error(error);
      }
    },

    /** How much of the photos bucket is used (bytes). */
    async storageUsage() {
      const { data, error } = await supabase.rpc("finance_storage_usage");
      if (error) return null;
      return data as { receipts: number; other: number };
    },
    /** The home server's key (made the first time); reset makes a new one. */
    async syncToken(reset = false) {
      const { data, error } = await supabase.rpc("finance_sync_token", { p_reset: reset });
      if (error) {
        console.error(error);
        return null;
      }
      return data as string;
    },
  };
}
