"use client";

// One expense with its receipt photo. A photo still in Tagged
// opens right away; one over a year old opens from the home server over Tailscale, and when
// that can't be reached it says so (the numbers still show).
import { P1, P2, NAME1, NAME2 } from "@/lib/people";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { BackPill, RowChevron } from "@/components/ios";
import { PopMenu } from "@/components/project/pop-menu";
import { serverPhotoUrl, useReceiptUrls } from "@/components/finance/parts";
import { useFinance } from "@/lib/finance";
import { useStore } from "@/lib/store";
import { budgetCategory, cents, isPhotoOnServerOnly } from "@/lib/finance-math";
import { askConfirm } from "@/lib/notice";

export default function ReceiptPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const fin = useFinance();
  const { expenses, cards, loading, actions } = useStore();
  const e = expenses.find((x) => x.id === id);
  const urls = useReceiptUrls(e ? [e] : []);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);

  if (loading || !fin.ready) return <p className="mt-10 text-center text-muted">Loading…</p>;
  if (!e)
    return (
      <div className="mx-auto max-w-[560px] px-4 lg:max-w-[760px] pt-3">
        <BackPill href="/finance/spending" label="Spending" />
        <p className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-5 text-center text-muted">That expense isn&apos;t here anymore.</p>
      </div>
    );

  const onServer = isPhotoOnServerOnly(e);
  const serverUrl = onServer ? serverPhotoUrl(fin.settings.server_base_url, e) : null;
  const src = onServer ? (serverUrl ? `${serverUrl}${tries ? `?t=${tries}` : ""}` : null) : e.receipt_path ? urls[e.receipt_path] : null;
  const project = e.card_id ? cards.find((c) => c.id === e.card_id) : null;
  const cat = budgetCategory(e, fin.plan);
  const color = fin.plan.find((p) => p.category === cat)?.color ?? "var(--subtle)";
  const photoLine = onServer
    ? `Over ${fin.settings.keep_months} months old · photo kept on the home server only (Receipts/${e.server_path})`
    : e.server_copied_at
      ? `Photo in Tagged · copied to the home server ${new Date(e.server_copied_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
      : e.receipt_path
        ? "Photo in Tagged · copies to the home server tonight"
        : "No photo · typed in";
  const row = "flex min-h-12 items-center gap-3 px-3.5";

  return (
    <div className="mx-auto w-full max-w-[560px] px-4 lg:max-w-[760px] pt-3 pb-28">
      <div className="flex h-11 items-center">
        <BackPill href="/finance/spending" label="Spending" />
      </div>
      {(e.receipt_path || e.server_path) &&
        (src && !failed ? (
          <div className="mt-2 flex h-[300px] items-center justify-center overflow-hidden rounded-lg bg-shade">
            <a href={src} target="_blank" rel="noreferrer" className="flex size-full items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- private, signed (or home server) URL */}
              <img src={src} alt={`Receipt from ${e.store || cat}`} onError={() => setFailed(true)} className="max-h-full max-w-full object-contain" />
            </a>
          </div>
        ) : onServer || failed ? (
          <div className="mt-2 flex h-[300px] flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-overlay px-8 text-center">
            <span className="flex size-[52px] items-center justify-center rounded-pill bg-well text-muted" aria-hidden>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="3.5" width="16" height="7" rx="1.5" />
                <rect x="4" y="13.5" width="16" height="7" rx="1.5" />
                <path d="M8 7h.01M8 17h.01" />
              </svg>
            </span>
            <div className="text-[17px] font-semibold">Photo on home server</div>
            <div className="text-[14px] leading-[19px] text-muted">
              {serverUrl ? "Turn on Tailscale on this device to see it. Everything else below is still here." : "Add the home server address in Finance settings to open old photos."}
            </div>
            {serverUrl && (
              <button type="button" onClick={() => (setFailed(false), setTries((t) => t + 1))} className="mt-1 h-[38px] rounded-pill bg-surface px-4 text-[14px] font-semibold text-accent">
                Try again
              </button>
            )}
          </div>
        ) : (
          <div className="mt-2 h-[300px] animate-pulse rounded-lg bg-well" />
        ))}

      <div className="mt-4 text-center">
        <div className="text-[44px] font-semibold tabular-nums">{cents(e.amount)}</div>
        <div className="text-[17px] font-semibold">{e.store || cat}</div>
        <div className="text-[14px] text-muted">{new Date(`${e.spent_on}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" })}</div>
      </div>

      <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft mt-4 overflow-hidden">
        <div className={row}>
          <span className="w-[90px] text-[15px] text-muted">Category</span>
          <PopMenu
            label="Category"
            buttonClassName="flex flex-1 items-center gap-1.5 text-left text-[16px] font-semibold"
            items={fin.plan.map((p) => ({ label: p.category, checked: p.category === cat, onClick: () => actions.updateExpense(e.id, { budget_category: p.category }) }))}
          >
            <span className="size-2.5 rounded-pill" style={{ background: color }} />
            {cat} ▾
          </PopMenu>
        </div>
        <div className={row}>
          <span className="w-[90px] text-[15px] text-muted">Paid by</span>
          <span className="flex-1 text-[16px] font-semibold">{e.paid_by === P1 ? NAME1 : e.paid_by === P2 ? NAME2 : "—"}</span>
        </div>
        {project ? (
          <Link href={`/projects/${project.id}`} className={row}>
            <span className="w-[90px] text-[15px] text-muted">Project</span>
            <span className="flex-1 truncate text-[16px] font-semibold text-accent capitalize">{project.title}</span>
            <RowChevron />
          </Link>
        ) : (
          <div className={row}>
            <span className="w-[90px] text-[15px] text-muted">Project</span>
            <span className="flex-1 text-[16px] text-muted">None</span>
          </div>
        )}
        {e.note && (
          <div className={row}>
            <span className="w-[90px] text-[15px] text-muted">Note</span>
            <span className="flex-1 text-[16px]">{e.note}</span>
          </div>
        )}
      </section>
      <p className="mt-2.5 rounded-lg bg-well px-3.5 py-2.5 text-[13px] text-muted">{photoLine}</p>
      <div className="mt-4 flex gap-2.5">
        <Link href={`/finance/add?e=${e.id}`} className="bg-accent hover:bg-accent-hover text-accent-ink flex h-[46px] flex-1 items-center justify-center rounded-md text-[15px] font-semibold">
          Edit
        </Link>
        <button
          type="button"
          onClick={async () => {
            if (!(await askConfirm({ title: "Delete this expense?", body: e.receipt_path ? "Its receipt photo goes too." : undefined, confirm: "Delete", danger: true }))) return;
            await actions.deleteExpense(e.id);
            router.push("/finance/spending");
          }}
          className="h-[46px] flex-1 rounded-pill bg-err-soft text-[15px] font-semibold text-err"
        >
          Delete
        </button>
      </div>
    </div>
  );
}
