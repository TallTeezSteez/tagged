"use client";

// Bills: every bill as a monthly amount, grouped by category, with
// Everyone / the owner / the other person / Both and category filters. Tap a bill to edit it in place (phone)
// or in the right panel (computer). ?b=<id> opens one; ?b=new adds one.
import { NAME1, NAME2, P1, P2 } from "@/lib/people";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { IosSegmented } from "@/components/ios";
import { Sheet } from "@/components/sheet";
import { BillEditor } from "@/components/finance/bill-editor";
import { BillIcon, FinancePage, GroupLabel, WhoDot, categoryLook, useWide } from "@/components/finance/parts";
import { useFinanceNumbers } from "@/components/finance/use-numbers";
import { billMonthly, cents, isMonthly, ordinal, type FinBill, type FinWho } from "@/lib/finance-math";
import { notify } from "@/lib/notice";

export default function BillsPage() {
  return (
    <Suspense>
      <Bills />
    </Suspense>
  );
}

function Bills() {
  const n = useFinanceNumbers();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const open = params.get("b");
  const wide = useWide();
  const [who, setWho] = useState<"all" | FinWho>("all");
  const [cat, setCat] = useState("All");
  // The bill we just closed ourselves (Save, Delete, or picking another): the address takes a
  // moment to follow, and a bill we deleted here mustn't read as "deleted on another device".
  const [left, setLeft] = useState<string | null>(null);
  const setOpen = (id: string | null) => {
    setLeft(open);
    router.replace(id ? `${pathname}?b=${id}` : pathname, { scroll: false });
  };

  const bills = n.fin.bills;
  const shown = bills.filter((b) => (who === "all" || b.who === who) && (cat === "All" || (cat === "Auto-delivery" ? b.auto_delivery : b.category === cat)));
  const active = shown.filter((b) => b.active);
  const off = shown.filter((b) => !b.active);
  const cats = [...new Set(bills.map((b) => b.category))];
  const groups = cats
    .map((c) => {
      const list = active.filter((b) => b.category === c).sort((a, b) => billMonthly(b) - billMonthly(a));
      return { c, list, total: list.reduce((t, b) => t + billMonthly(b), 0) };
    })
    .filter((g) => g.list.length)
    .sort((a, b) => b.total - a.total);
  const twice = bills.filter((b) => b.active && /already includes/i.test(b.notes));
  const twiceMonthly = twice.reduce((t, b) => t + billMonthly(b), 0);
  const share = n.people.share;
  // Bills paid from the Spending account (a haircut, nails): in the total, but not in Stays in Bills.
  const fromSpending = bills.filter((b) => b.active && b.account === "spending").reduce((t, b) => t + billMonthly(b), 0);
  const selected = open && open !== "new" ? bills.find((b) => b.id === open) ?? null : null;

  // The open bill was deleted on the other device: close it rather than show an empty editor
  // (saving that would have made the bill again).
  const missing = !!open && open !== "new" && open !== left && n.fin.ready && !selected;
  useEffect(() => {
    if (!missing) return;
    notify("That bill was deleted on another device.");
    router.replace(pathname, { scroll: false });
  }, [missing, router, pathname]);

  const sub = (b: FinBill) => {
    const when = isMonthly(b) ? (b.due_day ? `due ${ordinal(b.due_day)}` : "no due day") : b.next_due ? `next ${new Date(`${b.next_due}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : "no date";
    const pay = isMonthly(b) ? "Monthly" : `${cents(b.amount)} × ${b.per_year} a year`;
    return [pay, b.autopay ? "Autopay" : "Pay by hand", b.auto_delivery ? "Auto-delivery" : "", when, b.account === "spending" ? "Spending acct" : ""].filter(Boolean).join(" · ");
  };

  const row = (b: FinBill) => {
    const isOpen = open === b.id;
    return (
      <div key={b.id}>
        <button type="button" onClick={() => setOpen(isOpen ? null : b.id)} className={`flex min-h-14 w-full items-center gap-3 px-3.5 text-left ${isOpen ? "lg:bg-accent-soft" : ""}`}>
          <BillIcon name={b.name} category={b.category} link={b.link} />
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-[16px] font-semibold ${b.active ? (/already includes/i.test(b.notes) ? "text-warn" : "") : "text-muted"}`}>{b.name}</span>
            <span className="block truncate text-[13px] text-muted">{sub(b)}</span>
          </span>
          {b.auto_delivery && (
            <span className="hidden shrink-0 rounded-pill bg-accent-soft px-2 py-0.5 text-[12px] font-semibold text-accent sm:inline">Auto-delivery</span>
          )}
          <WhoDot who={b.who} size={22} />
          <span className="text-right">
            <span className={`block text-[16px] font-semibold tabular-nums ${b.active ? "" : "text-muted line-through"}`}>{cents(billMonthly(b))}</span>
            <span className="block text-[12px] text-muted">a month</span>
          </span>
        </button>
        {isOpen && !wide && (
          <div className="px-3.5 pt-1 pb-4">
            <BillEditor key={b.id} bill={b} onDone={() => setOpen(null)} />
          </div>
        )}
      </div>
    );
  };

  return (
    <FinancePage
      title="Bills"
      right={
        <button type="button" aria-label="Add bill" onClick={() => setOpen("new")} className="bg-accent hover:bg-accent-hover text-accent-ink flex h-9 items-center justify-center rounded-md px-3 text-[14px] font-semibold">
          + <span className="ml-1 hidden lg:inline">Add bill</span>
        </button>
      }
    >
      <div className="lg:flex lg:items-start lg:gap-6">
        <div className="min-w-0 lg:flex-1">
          <section className="mt-2.5 rounded-lg bg-surface px-4 py-3.5">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[30px] font-semibold tabular-nums">{cents(n.monthBills)}</span>
              <span className="text-[15px] text-muted">a month</span>
            </div>
            <div className="mt-0.5 text-[14px] text-muted">
              {bills.filter((b) => b.active).length} active · every bill turned into a monthly amount
              {fromSpending > 0 ? ` · ${cents(fromSpending)} of it is paid from Spending` : ""}
            </div>
            <div className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded-pill">
              <span style={{ flex: n.people[P1], background: "var(--blue)" }} />
              <span style={{ flex: n.people[P2], background: "var(--pink)" }} />
            </div>
            <div className="mt-1.5 flex justify-between text-[13px]">
              <span>
                <b>{NAME1}</b> <span className="text-muted">{cents(n.people[P1])}</span>
              </span>
              <span>
                <b>{NAME2}</b> <span className="text-muted">{cents(n.people[P2])}</span>
              </span>
            </div>
            <p className="mt-1.5 text-[12px] text-muted">
              Shared bills split {Math.round(share * 100)} / {100 - Math.round(share * 100)} {n.fin.settings.split_mode === "pay" ? "by take-home pay" : "(set in Finance settings)"}; {NAME1}&apos;s and {NAME2}&apos;s own bills stay theirs.
            </p>
          </section>

          <IosSegmented
            className="mt-3"
            label="Whose bills"
            value={who}
            onChange={setWho}
            options={[
              ["all", "Everyone"],
              [P1, NAME1],
              [P2, NAME2],
              ["both", "Both"],
            ]}
          />
          <div className="no-scrollbar mt-2.5 flex gap-1.5 overflow-x-auto">
            {["All", ...(bills.some((b) => b.auto_delivery) ? ["Auto-delivery"] : []), ...cats].map((c) => (
              <button key={c} type="button" onClick={() => setCat(c)} className={`h-8 shrink-0 rounded-md px-3 text-[13px] ${cat === c ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface font-semibold"}`}>
                {c === "All" ? c : c === "Auto-delivery" ? `📦 ${c}` : `${categoryLook(c).emoji} ${c}`}
              </button>
            ))}
          </div>

          {twice.length > 0 && (
            <section className="mt-3 flex gap-2.5 rounded-lg bg-warn-soft px-3.5 py-3">
              <span className="flex-1 text-[14px] leading-[19px]">
                <b className="text-warn">Maybe paying twice · {cents(twiceMonthly)}/mo</b>
                <br />
                {twice.map((b) => b.name).join(", ")}: the notes say another plan already includes {twice.length > 1 ? "them" : "it"}. Turn off what you cancel.
              </span>
            </section>
          )}

          {/* A wide monitor: the groups flow into two columns, so the list is half as long. */}
          <div className="3xl:columns-2 3xl:gap-x-5">
            {groups.map((g) => (
              <div key={g.c} className="break-inside-avoid">
                <GroupLabel label={`${categoryLook(g.c).emoji} ${g.c.toUpperCase()}`} right={<span className="text-[13px] font-semibold text-muted tabular-nums">{cents(g.total)}</span>} />
                <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">{g.list.map(row)}</section>
              </div>
            ))}
            {off.length > 0 && (
              <div className="break-inside-avoid">
                <GroupLabel label="TURNED OFF" count={off.length} />
                <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">{off.map(row)}</section>
              </div>
            )}
          </div>
          {!shown.length && <p className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-5 text-center text-muted">No bills here.</p>}
          <p className="px-1.5 pt-3 text-[13px] leading-[18px] text-muted">Groceries and gas live in the spending plan, so card swipes for them aren&apos;t counted twice. A bill marked Spending acct is paid from the Spending account, and Moves to Spending on Paychecks covers it.</p>
        </div>

        {/* Computer: the picked bill (or a new one) in a right panel. */}
        <aside className="hidden w-[380px] shrink-0 lg:block xl:w-[420px] lg:sticky lg:top-6">
          {!wide || missing ? null : open ? (
            // On a short screen (a laptop) the panel is taller than the window. It stays put while the
            // list scrolls, so it gets its own scroll, or Save and Delete can't be reached.
            <section className="mt-2.5 rounded-lg bg-surface p-4 lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto">
              {!selected && <div className="pb-3 text-[12px] font-semibold tracking-[0.6px] text-muted uppercase">New bill</div>}
              <BillEditor key={open} bill={selected} onDone={() => setOpen(null)} />
            </section>
          ) : (
            <p className="mt-2.5 rounded-lg bg-surface p-5 text-[14px] text-muted">Pick a bill to see and change it.</p>
          )}
        </aside>
      </div>

      {/* Phone: a new bill opens in a sheet. */}
      {open === "new" && !wide && (
        <Sheet open onClose={() => setOpen(null)} title="New bill">
          <div className="pt-2">
            <h2 className="pb-3 text-center text-[17px] font-semibold">New bill</h2>
            <BillEditor bill={null} onDone={() => setOpen(null)} />
          </div>
        </Sheet>
      )}
    </FinancePage>
  );
}
