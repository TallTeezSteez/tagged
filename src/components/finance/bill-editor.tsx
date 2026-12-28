"use client";

// Add or edit a bill: name; each payment and how often; due day (or
// next due date) and category; whose bill and which account pays; autopay, auto-delivery, on/off;
// website; notes. Every setting shows once. Saves on Save, and only
// the fields that were changed, so the other person's edit to the same bill isn't undone.
import { NAME1, NAME2, P1, P2 } from "@/lib/people";
import Link from "next/link";
import { useState } from "react";
import { ChangedNote, LastChanged, useOpened } from "@/components/changed-note";
import { IosSegmented } from "@/components/ios";
import { Switch } from "@/components/switch";
import { MoneyField, billSite, moneyText, parseMoney } from "@/components/finance/parts";
import { parseLink } from "@/lib/shopping";
import { useFinance } from "@/lib/finance";
import { askConfirm } from "@/lib/notice";
import { billMonthly, cents, dollars, perYearForWeeks, isMonthly, firstShare, type FinBill, type FinWho } from "@/lib/finance-math";

// How often a bill is paid, as payments a year. Anything else is typed as "every N weeks".
const FREQ: [number, string][] = [
  [52, "Weekly"],
  [26, "Every 2 weeks"],
  [12, "Monthly"],
  [6, "Every 2 months"],
  [4, "Every 3 months"],
  [2, "Twice a year"],
  [1, "Yearly"],
];
const isPreset = (perYear: number) => FREQ.some(([n]) => n === perYear);
/** 52 ÷ payments a year, to one decimal ("5.5"), for the Every N weeks box. */
const weeksText = (perYear: number) => String(Math.round(520 / perYear) / 10);
export const BILL_CATEGORIES = ["House", "Utilities", "Vehicles", "Insurance", "Loans", "Subscriptions", "Pets", "Storage", "Hunting", "Other"];

export function BillEditor(props: { bill: FinBill | null; onDone: () => void }) {
  // "Show latest" starts the form over from the bill as it is now.
  const [fresh, setFresh] = useState(0);
  return <BillForm key={fresh} {...props} onRefresh={() => setFresh((n) => n + 1)} />;
}

function BillForm({ bill: live, onDone, onRefresh }: { bill: FinBill | null; onDone: () => void; onRefresh: () => void }) {
  const fin = useFinance();
  const { actions } = fin;
  // `bill` is the bill as it was when this opened; `live` keeps following the other person's edits.
  const { base: bill, changed } = useOpened(live);
  // The card or loan this bill pays (linked from Cards & Debts), shown so the two read as one.
  const loan = bill ? (fin.debts.find((d) => d.bill_id === bill.id) ?? null) : null;
  const [name, setName] = useState(bill?.name ?? "");
  const [who, setWho] = useState<FinWho>(bill?.who ?? "both");
  const [category, setCategory] = useState(bill?.category ?? "Other");
  const [amount, setAmount] = useState(moneyText(bill?.amount));
  const [perYear, setPerYear] = useState(bill?.per_year ?? 12);
  // "Every N weeks" (a haircut every 5.5 weeks): typed in weeks, saved as payments a year.
  const startWeeks = bill && !isPreset(bill.per_year) ? weeksText(bill.per_year) : "";
  const [weeks, setWeeks] = useState(startWeeks);
  // The How often dropdown is on "Every N weeks…" (its weeks box shows).
  const [custom, setCustom] = useState(!!startWeeks);
  const [dueDay, setDueDay] = useState(bill?.due_day ? String(bill.due_day) : "");
  const [nextDue, setNextDue] = useState(bill?.next_due ?? "");
  const [account, setAccount] = useState<FinBill["account"]>(bill?.account ?? "bills");
  const [autopay, setAutopay] = useState(bill?.autopay ?? true);
  const [delivery, setDelivery] = useState(bill?.auto_delivery ?? false);
  const [link, setLink] = useState(bill?.link ?? "");
  // Until the Website box is typed in, it fills itself from a company name we know (Chewy…).
  const [linkAuto, setLinkAuto] = useState(!bill?.link);
  const [active, setActive] = useState(bill?.active ?? true);
  const [notes, setNotes] = useState(bill?.notes ?? "");
  const [error, setError] = useState("");
  // Once Save is pressed our own save changes the bill too; that isn't "another device".
  const [saved, setSaved] = useState(false);

  const cats = [...new Set([...BILL_CATEGORIES, ...fin.bills.map((b) => b.category)])];
  const amt = parseMoney(amount);
  // An untouched odd frequency keeps its exact saved number.
  const per = custom ? (Number(weeks) > 0 ? (bill && weeks === startWeeks ? bill.per_year : perYearForWeeks(Number(weeks))) : 0) : perYear;
  const monthly = amt && !Number.isNaN(amt) && per > 0 ? billMonthly({ amount: amt, per_year: per }) : null;
  const share = firstShare(fin);
  const payer =
    who === P1 ? `${NAME1} pays all of it` : who === P2 ? `${NAME2} pays all of it` : `Split ${Math.round(share * 100)} / ${100 - Math.round(share * 100)} by pay`;

  function save() {
    if (!name.trim()) return setError("Give it a name.");
    if (amt === null || Number.isNaN(amt)) return setError("Type the cost of each payment, like 54.27.");
    if (!(per > 0 && per <= 365)) return setError(custom ? "Type how many weeks are between payments, like 6." : "Pick how often it's paid.");
    const day = dueDay ? Number(dueDay) : null;
    if (day !== null && !(day >= 1 && day <= 31)) return setError("The due day is a number from 1 to 31.");
    const site = parseLink(link);
    if (site === "bad") return setError("The website needs to be a full link, like chewy.com.");
    actions.saveBill(
      {
        name: name.trim(),
        who,
        category: category.trim() || "Other",
        amount: amt,
        per_year: per,
        due_day: isMonthly({ per_year: per }) ? day : null,
        next_due: isMonthly({ per_year: per }) ? null : nextDue || null,
        account,
        autopay,
        auto_delivery: delivery,
        link: site,
        active,
        notes: notes.trim(),
      },
      bill,
    );
    setSaved(true);
    onDone();
  }

  const label = "block px-1 pb-1.5 text-[11px] font-semibold tracking-[0.5px] text-muted uppercase";
  const box = "block rounded-lg bg-well px-3 py-2";
  const boxLabel = "block text-[11px] font-semibold tracking-[0.5px] text-muted uppercase";
  const control = "bare w-full min-w-0 bg-transparent text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-muted";

  return (
    <div className="flex flex-col gap-3">
      {changed && !saved && <ChangedNote what="bill" onRefresh={onRefresh} />}
      <input
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          if (linkAuto) setLink(billSite(e.target.value) ?? "");
        }}
        placeholder="Bill name"
        aria-label="Bill name"
        className="w-full rounded-lg bg-well px-3 py-2.5 text-[17px] font-semibold outline-none placeholder:font-normal placeholder:text-muted"
      />
      <div>
        <div className="grid grid-cols-2 gap-2">
          <MoneyField label="Each payment" value={amount} onChange={setAmount} />
          <label className={box}>
            <span className={boxLabel}>How often</span>
            <select
              value={custom ? "weeks" : String(perYear)}
              onChange={(e) => {
                if (e.target.value === "weeks") return setCustom(true);
                setCustom(false);
                setPerYear(Number(e.target.value));
              }}
              className={control}
            >
              {FREQ.map(([f, text]) => (
                <option key={f} value={f}>
                  {text}
                </option>
              ))}
              <option value="weeks">Every N weeks…</option>
            </select>
          </label>
        </div>
        {custom && (
          <label className={`${box} mt-2 flex items-center gap-2`}>
            <span className="text-[15px] font-semibold">Every</span>
            <input
              value={weeks}
              onChange={(e) => setWeeks(e.target.value.replace(/[^0-9.]/g, "").slice(0, 4))}
              placeholder="5.5"
              inputMode="decimal"
              aria-label="Every this many weeks"
              className="bare w-12 bg-transparent text-center text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-muted"
            />
            <span className="text-[15px] font-semibold">weeks</span>
          </label>
        )}
        {monthly !== null && !isMonthly({ per_year: per }) && <p className="px-1 pt-1.5 text-[13px] text-muted">That&apos;s {cents(monthly)} a month.</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {isMonthly({ per_year: per }) ? (
          <MoneyField label="Due day of the month" value={dueDay} onChange={(v) => setDueDay(v.replace(/\D/g, "").slice(0, 2))} placeholder="like 15" prefix="" inputMode="numeric" />
        ) : (
          <label className={box}>
            <span className={boxLabel}>Next due</span>
            <input type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} className={control} />
          </label>
        )}
        <label className={box}>
          <span className={boxLabel}>Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={control}>
            {cats.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <span className={label}>Whose bill · {payer}</span>
        <IosSegmented
          label="Whose bill"
          value={who}
          onChange={setWho}
          options={[
            [P1, NAME1],
            [P2, NAME2],
            ["both", "Both"],
          ]}
        />
      </div>
      <div>
        <span className={label}>Paid from</span>
        <IosSegmented
          label="Paid from"
          value={account}
          onChange={setAccount}
          options={[
            ["bills", "Bills account"],
            ["spending", "Spending account"],
          ]}
        />
      </div>
      <div className="bg-surface/30 rounded-lg divide-y divide-line-soft overflow-hidden border border-line-soft">
        <div className="flex min-h-11 items-center px-3.5">
          <span className="flex-1 text-[15px] font-semibold">Autopay</span>
          <Switch on={autopay} onChange={setAutopay} label="Autopay" />
        </div>
        <div className="flex min-h-11 items-center px-3.5">
          <span className="flex-1 text-[15px] font-semibold">
            Auto-delivery <span className="text-[13px] font-normal text-muted">· ships on a schedule</span>
          </span>
          <Switch on={delivery} onChange={setDelivery} label="Auto-delivery" />
        </div>
        <div className="flex min-h-11 items-center px-3.5">
          <span className="flex-1 text-[15px] font-semibold">
            Active <span className="text-[13px] font-normal text-muted">· off leaves it out of every total</span>
          </span>
          <Switch on={active} onChange={setActive} label="Active" />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <label className={`${box} min-w-0 flex-1`}>
          <span className={boxLabel}>Website</span>
          <input
            value={link}
            onChange={(e) => {
              setLink(e.target.value);
              setLinkAuto(false);
            }}
            placeholder="Where you pay or manage it"
            inputMode="url"
            autoCapitalize="off"
            className={`${control} text-[15px]`}
          />
        </label>
        {bill?.link && (
          <a href={bill.link} target="_blank" rel="noreferrer" className="flex h-11 shrink-0 items-center rounded-pill bg-well px-4 text-[14px] font-semibold text-accent">
            Open
          </a>
        )}
      </div>
      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes" rows={2} aria-label="Notes" className="w-full resize-y rounded-lg bg-well px-3 py-2.5 text-[15px] outline-none placeholder:text-muted" />
      <LastChanged at={bill?.updated_at} by={bill?.updated_by} />
      {loan && (
        <Link href="/finance/debts" className="flex min-h-11 items-center gap-2 rounded-lg bg-well px-3 text-[14px]">
          <span className="min-w-0 flex-1 truncate">
            <b>This pays {loan.name === bill?.name ? "the loan" : loan.name}</b>
            {loan.balance !== null ? ` · ${dollars(loan.balance)} owed` : ""}
            {loan.apr !== null ? ` at ${loan.apr}%` : ""}
          </span>
          <span className="font-semibold text-accent">Cards &amp; Debts ›</span>
        </Link>
      )}
      {error && <p role="alert" className="px-1 text-[14px] font-semibold text-err">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={save} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-12 flex-1 rounded-md text-[16px] font-semibold">
          {bill ? "Save" : "Add bill"}
        </button>
        {bill && (
          <button
            type="button"
            onClick={async () => {
              if (!(await askConfirm({ title: `Delete "${bill.name}"?`, body: "Turning it off keeps it instead.", confirm: "Delete", danger: true }))) return;
              // Close first, so the page knows this bill went away on purpose.
              onDone();
              actions.deleteBill(bill.id);
            }}
            className="min-h-12 rounded-pill bg-err-soft px-5 text-[15px] font-semibold text-err"
          >
            Delete
          </button>
        )}
      </div>
    </div>
  );
}
