"use client";

// Finance settings: how shared bills are split, pay and
// the spending plan, the accounts, receipt photo storage and the home server copy, the Excel
// copy, and who can see Finance.
import { NAME1, NAME2, P1, P2 } from "@/lib/people";
import Link from "next/link";
import { useEffect, useState } from "react";
import { IosSegmented, RowChevron } from "@/components/ios";
import { FinancePage, GroupLabel, MoneyField } from "@/components/finance/parts";
import { LockSettings } from "@/components/finance/lock";
import { dayLabel, useFinanceNumbers } from "@/components/finance/use-numbers";
import { useFinance } from "@/lib/finance";
import { cents, dollars } from "@/lib/finance-math";
import { fileSize } from "@/lib/files";
import { askConfirm, notify } from "@/lib/notice";

const FREE_STORAGE = 1024 * 1024 * 1024; // Supabase free plan: 1 GB of file storage.

export default function FinanceSettingsPage() {
  const n = useFinanceNumbers();
  const fin = useFinance();
  const { settings, actions } = fin;
  const [usage, setUsage] = useState<{ receipts: number; other: number } | null>(null);
  const [server, setServer] = useState(settings.server_base_url ?? "");
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const [manual, setManual] = useState("");
  const [pct, setPct] = useState(String(settings.split_one));

  useEffect(() => {
    let live = true;
    if (fin.ready) actions.storageUsage().then((u) => live && setUsage(u));
    return () => {
      live = false;
    };
  }, [fin.ready, actions]);

  const share = n.people.share;
  const wPct = Math.round(share * 100);
  const lastCopy = n.expenses.map((e) => e.server_copied_at).filter(Boolean).sort().at(-1) ?? null;
  const copiedCount = n.expenses.filter((e) => e.server_copied_at).length;
  const waiting = n.expenses.filter((e) => e.receipt_path && !e.server_copied_at && !e.receipt_removed_at).length;
  const used = usage ? usage.receipts + usage.other : 0;

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      // The browser wouldn't copy it: show it in a box to copy by hand.
      setManual(text);
    }
  }

  return (
    <FinancePage title="Finance settings">
      {/* The same page width as the other screens, so the row of screens doesn't jump when you
          land here; three columns on a wide monitor. */}
      <div className="lg:columns-2 lg:gap-x-6 3xl:columns-3">
        <div className="break-inside-avoid">
          <GroupLabel label="HOW WE SPLIT SHARED BILLS" />
          <section className="rounded-lg bg-surface p-4">
            <div className="flex justify-between text-[17px] font-semibold">
              <span className="text-blue">{NAME1} {wPct}%</span>
              <span className="text-pink">{NAME2} {100 - wPct}%</span>
            </div>
            <div className="mt-2.5 h-2.5 rounded-pill" style={{ background: `linear-gradient(90deg, var(--blue) ${wPct}%, var(--pink) ${wPct}%)` }} />
            <IosSegmented
              className="mt-4"
              label="How to split"
              value={settings.split_mode}
              onChange={(v) => actions.updateSettings({ split_mode: v })}
              options={[
                ["pay", "By take-home pay"],
                ["percent", "Set a percent"],
              ]}
            />
            {settings.split_mode === "percent" && (
              <div className="mt-2.5 flex items-center gap-2">
                <div className="w-32">
                  <MoneyField label={`${NAME1}'s %`} value={pct} onChange={(v) => setPct(v.replace(/\D/g, "").slice(0, 3))} prefix="" inputMode="numeric" />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const v = Number(pct);
                    if (v >= 0 && v <= 100) actions.updateSettings({ split_one: v });
                  }}
                  className="h-10 rounded-pill bg-well px-4 text-[14px] font-semibold text-accent"
                >
                  Use {pct || 0} / {100 - (Number(pct) || 0)}
                </button>
              </div>
            )}
            <p className="mt-2.5 text-[13px] leading-[18px] text-muted">
              {settings.split_mode === "pay"
                ? "Shared (Both) bills and the spending plan split by what each of you takes home. It updates itself when pay or a paystub changes."
                : "Shared (Both) bills and the spending plan split by the percent you set."}{" "}
              Bills marked {NAME1} or {NAME2} are always paid by that person.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
              <div className="rounded-lg bg-well px-3 py-2">
                <div className="text-muted">{NAME1} pays a month</div>
                <div className="text-[16px] font-semibold tabular-nums">{cents(n.people[P1])}</div>
                <div className="text-[12px] text-muted">{dollars(n.people.own[P1])} their own</div>
              </div>
              <div className="rounded-lg bg-well px-3 py-2">
                <div className="text-muted">{NAME2} pays a month</div>
                <div className="text-[16px] font-semibold tabular-nums">{cents(n.people[P2])}</div>
                <div className="text-[12px] text-muted">{dollars(n.people.own[P2])} their own</div>
              </div>
            </div>
          </section>

          <GroupLabel label="PAY AND PLAN" />
          <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
            {fin.people.map((p) => (
              <Link key={p.person} href="/finance/paychecks" className="flex min-h-12 items-center gap-3 px-3.5">
                <span className="flex-1 text-[16px]">{p.person === P1 ? `${NAME1}'s pay` : `${NAME2}'s pay`}</span>
                <span className="text-[15px] text-muted">{p.pay_type === "salary" ? `${dollars(p.annual_salary ?? 0)} a year` : `${cents(p.hourly_rate ?? 0)} an hour`}</span>
                <RowChevron />
              </Link>
            ))}
            <Link href="/finance/spending" className="flex min-h-12 items-center gap-3 px-3.5">
              <span className="flex-1 text-[16px]">Spending plan</span>
              <span className="text-[15px] text-muted">{dollars(n.plan)} a month</span>
              <RowChevron />
            </Link>
          </section>

          <GroupLabel label="ACCOUNTS · CAPITAL ONE 360" />
          <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
            {(
              [
                ["Bills checking", "Both paychecks land here · bills and yearly bills come out", "var(--accent)"],
                ["Spending checking", "Payday transfer for groceries, gas and bills paid from Spending", "var(--area-2)"],
                ["Performance Savings", "Emergency fund and savings goals", "var(--ok)"],
              ] as const
            ).map(([l, sub, c]) => (
              <div key={l} className="flex min-h-[54px] items-center gap-3 px-3.5">
                <span className="h-8 w-3 shrink-0 rounded-xs" style={{ background: c }} />
                <span>
                  <span className="block text-[16px] font-semibold">{l}</span>
                  <span className="block text-[13px] text-muted">{sub}</span>
                </span>
              </div>
            ))}
          </section>
          <p className="px-1.5 pt-1.5 text-[13px] text-muted">No account or card numbers are stored. Last 4 digits at most.</p>
        </div>

        <div className="break-inside-avoid">
          <GroupLabel label="RECEIPT PHOTOS" />
          <section className="rounded-lg bg-surface p-4">
            <div className="flex items-baseline">
              <span className="flex-1 text-[15px] font-semibold">Tagged photo storage</span>
              <span className="text-[14px] text-muted">{usage ? <><b className="text-ink">{fileSize(used)}</b> of 1 GB free</> : "…"}</span>
            </div>
            <div className="mt-2.5 flex h-2.5 gap-0.5 overflow-hidden rounded-pill bg-line">
              <span style={{ width: `${((usage?.receipts ?? 0) / FREE_STORAGE) * 100}%`, background: "var(--ok)" }} />
              <span style={{ width: `${((usage?.other ?? 0) / FREE_STORAGE) * 100}%`, background: "var(--accent)" }} />
            </div>
            <div className="mt-2 flex gap-3.5 text-[13px] text-muted">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-pill bg-ok" />
                Receipts {usage ? fileSize(usage.receipts) : ""}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-pill bg-accent" />
                Project photos {usage ? fileSize(usage.other) : ""}
              </span>
            </div>
          </section>
          <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft mt-2.5 overflow-hidden">
            <div className="flex min-h-[54px] items-center gap-3 px-3.5 py-2">
              <span className={`size-6 shrink-0 rounded-pill ${lastCopy ? "bg-ok-soft" : "bg-warn-soft"}`} />
              <span className="flex-1">
                <span className="block text-[16px] font-semibold">Copied to the home server</span>
                <span className="block text-[13px] text-muted">
                  {lastCopy ? `Last ${dayLabel(lastCopy.slice(0, 10))} · ${copiedCount} photos` : "Not set up yet"} · {waiting} waiting · Receipts/Year/Month
                </span>
              </span>
            </div>
            <div className="flex min-h-[54px] items-center gap-3 px-3.5 py-2">
              <span className="flex-1">
                <span className="block text-[16px] font-semibold">Keep in Tagged for</span>
                <span className="block text-[13px] text-muted">Then home server only, once its copy is checked</span>
              </span>
              <span className="text-[15px] font-semibold">{settings.keep_months} months</span>
            </div>
            <div className="px-3.5 py-3">
              <span className="block text-[16px] font-semibold">Older photos open from</span>
              <span className="block text-[13px] text-muted">The home server&apos;s Tailscale address for the Receipts share (https only)</span>
              <div className="mt-2 flex gap-2">
                <input
                  value={server}
                  onChange={(e) => setServer(e.target.value)}
                  placeholder="https://your-server.your-tailnet.ts.net/receipts"
                  aria-label="Home server receipts address"
                  autoCapitalize="off"
                  className="min-w-0 flex-1 rounded-lg bg-well px-3 py-2 text-[14px] outline-none placeholder:text-muted"
                />
                <button
                  type="button"
                  onClick={() => {
                    const v = server.trim();
                    if (v && !/^https:\/\//.test(v)) return notify("It needs to start with https://", "err");
                    actions.updateSettings({ server_base_url: v || null });
                  }}
                  className="h-10 shrink-0 rounded-pill bg-well px-4 text-[14px] font-semibold text-accent"
                >
                  Save
                </button>
              </div>
            </div>
            <div className="px-3.5 py-3">
              <span className="block text-[16px] font-semibold">Home server key</span>
              <span className="block text-[13px] text-muted">The nightly job uses it to copy receipts and the Excel file. Keep it private.</span>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const t = await actions.syncToken();
                    if (t) copy(t, "key");
                  }}
                  className="h-10 rounded-pill bg-well px-4 text-[14px] font-semibold text-accent"
                >
                  {copied === "key" ? "Copied" : "Copy key"}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!(await askConfirm({ title: "Make a new key?", body: "The old one stops working, and the home server's script needs the new one.", confirm: "Make a new key", danger: true }))) return;
                    const t = await actions.syncToken(true);
                    if (t) setToken(t);
                  }}
                  className="h-10 rounded-pill bg-well px-4 text-[14px] font-semibold text-err"
                >
                  New key
                </button>
              </div>
              {token && <p className="mt-2 text-[13px] text-muted">New key made. Copy it and paste it into the script on the home server.</p>}
              {manual && (
                <label className="mt-2 block text-[13px] text-muted">
                  Couldn&apos;t copy it for you. Select this and copy it:
                  <input readOnly value={manual} onFocus={(e) => e.target.select()} aria-label="Text to copy" className="mt-1 w-full rounded-lg bg-well px-3 py-2 text-[13px] text-ink outline-none" />
                </label>
              )}
            </div>
          </section>

        </div>

        <div className="break-inside-avoid">
          <GroupLabel label="EXCEL COPY" />
          <section className="rounded-lg bg-surface p-4">
            <div className="text-[16px] font-semibold">Nightly copy to OneDrive</div>
            <p className="mt-0.5 text-[13px] leading-[18px] text-muted">
              Household/Finances/household_finances.xlsx, written fresh each night by the home server. Read-only: edits in Excel don&apos;t come back to Tagged.
            </p>
            <a href="/api/finance/export" className="mt-3 flex h-11 items-center justify-center rounded-pill bg-well text-[15px] font-semibold text-accent">
              Export to Excel now
            </a>
          </section>

          <LockSettings />

          <GroupLabel label="WHO CAN SEE FINANCE" />
          <section className="flex items-center gap-3 rounded-lg bg-surface px-3.5 py-3">
            <span className="flex">
              <span className="flex size-[30px] items-center justify-center rounded-pill border-2 border-[var(--surface)] bg-blue text-[13px] font-semibold text-accent-ink">W</span>
              <span className="-ml-2 flex size-[30px] items-center justify-center rounded-pill border-2 border-[var(--surface)] bg-pink text-[13px] font-semibold text-accent-ink">J</span>
            </span>
            <span className="flex-1 text-[14px] leading-[19px]">{NAME1} and {NAME2} only. Anyone else who gets a Tagged login won&apos;t see it.</span>
          </section>
        </div>
      </div>
    </FinancePage>
  );
}
