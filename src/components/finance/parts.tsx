"use client";

// Shared pieces of the Finance screens, in the Tagged 3 look: flat cards,
// big tabular numbers, plain labels, and the one bar style (plan vs actual, red only when over).
import { INITIAL1, INITIAL2, NAME1, NAME2, P1, P2 } from "@/lib/people";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BackPill, GroupLabel, RowChevron } from "@/components/ios";
import { Sheet } from "@/components/sheet";
import { useFinance } from "@/lib/finance";
import { WIDE_PAGE } from "@/lib/page-width";
import { FINANCE_PAGES } from "@/components/sidebar-lists";
import { useStore } from "@/lib/store";
import { cents, dollars, isPhotoOnServerOnly, type FinWho } from "@/lib/finance-math";
import type { Expense } from "@/lib/types";

/** The page frame: back pill, title, optional right-side buttons, the content. */
export function FinancePage({
  title,
  back = { href: "/finance", label: "Finance" },
  right,
  sub,
  children,
  narrow = false,
}: {
  title: string;
  back?: { href: string; label: string } | null;
  right?: React.ReactNode;
  sub?: React.ReactNode;
  children: React.ReactNode;
  narrow?: boolean;
}) {
  const { ready, loading } = useFinance();
  const pathname = usePathname();
  // Phone and tablet: a row of the Finance screens under the title, so every screen is one tap
  // from the others (the computer menu does this on a computer).
  const onScreen = FINANCE_PAGES.some((x) => x.href === pathname);
  // On a phone the row of screens is wider than the screen, so bring the current one into view.
  const chipsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = chipsRef.current;
    const on = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !on) return;
    const left = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
    row.scrollLeft = Math.max(0, left);
  }, [pathname, ready]);
  return (
    <div className="min-h-[calc(100dvh-env(safe-area-inset-top))] w-full">
      <main className={`mx-auto w-full px-4 pt-3 pb-28 md:px-6 md:pt-8 lg:px-12 ${narrow ? "max-w-[760px] lg:max-w-[1100px]" : WIDE_PAGE}`}>
        {back && (
          <div className="flex h-11 items-center lg:hidden">
            <BackPill href={back.href} label={back.label} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2.5 px-1">
          <h1 className="min-w-0 flex-1 text-[32px] leading-10 font-semibold lg:text-[34px]">{title}</h1>
          {right}
        </div>
        {sub && <div className="px-1 pt-0.5 text-[14px] text-muted">{sub}</div>}
        {onScreen && (
          <nav ref={chipsRef} aria-label="Finance screens" data-no-swipe className="-mx-4 mt-3 mb-1 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:-mx-6 md:px-6">
            {FINANCE_PAGES.map((x) => {
              const on = x.href === pathname;
              return (
                <Link
                  key={x.href}
                  href={x.href}
                  aria-current={on ? "page" : undefined}
                  className={`flex h-9 shrink-0 items-center rounded-md px-4 text-[14px] font-semibold ${on ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface text-ink"}`}
                >
                  {x.label}
                </Link>
              );
            })}
          </nav>
        )}
        {loading ? (
          <p className="mt-8 text-center text-muted">Loading…</p>
        ) : !ready ? (
          <p className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-5 text-center text-muted">Finance needs a database update that isn&apos;t applied yet.</p>
        ) : (
          children
        )}
      </main>
    </div>
  );
}

/** A big-number card for the top of a page. */
export function StatCard({
  label,
  value,
  sub,
  href,
  onClick,
  tone,
  right,
  children,
  className = "",
}: {
  label: string;
  value: string;
  sub?: React.ReactNode;
  href?: string;
  /** Makes the whole card a button (when there's no href). */
  onClick?: () => void;
  tone?: "green" | "red";
  right?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  const body = (
    <>
      <div className="flex items-baseline gap-2">
        <span className="flex-1 text-[13px] font-semibold text-muted lg:text-[14px]">{label}</span>
        {right}
      </div>
      <div className={`mt-1 text-[26px] leading-8 font-semibold tabular-nums lg:text-[32px] lg:leading-10 ${tone === "green" ? "text-ok" : tone === "red" ? "text-err" : ""}`}>{value}</div>
      {sub && <div className="mt-0.5 text-[13px] text-muted">{sub}</div>}
      {children}
    </>
  );
  // A column, so a card that is a button lines its label up with the cards beside it
  // (a button centers what's inside it otherwise).
  const cls = `flex flex-col rounded-lg bg-surface p-3.5 lg:p-[18px] ${className}`;
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : onClick ? (
    <button type="button" onClick={onClick} className={`${cls} w-full text-left`}>
      {body}
    </button>
  ) : (
    <section className={cls}>{body}</section>
  );
}

/** A thin progress bar. */
export function Progress({ fraction, height = 8, color = "var(--accent)" }: { fraction: number; height?: number; color?: string }) {
  return (
    <div className="overflow-hidden rounded-pill bg-line" style={{ height }}>
      <div className="h-full rounded-pill" style={{ width: `${Math.max(0, Math.min(1, fraction)) * 100}%`, background: color }} />
    </div>
  );
}

/** Plan vs actual: one bar, red only when over (with a tick where the plan ends). */
export function PlanBar({ plan, actual, height = 8 }: { plan: number; actual: number; height?: number }) {
  const over = actual > plan;
  const max = Math.max(plan, actual) || 1;
  return (
    <div className="relative rounded-pill bg-line" style={{ height }}>
      <div className="h-full rounded-pill" style={{ width: `${(actual / max) * 100}%`, background: over ? "var(--err)" : "var(--accent)" }} />
      {over && plan > 0 && <span aria-hidden className="absolute -top-[3px] w-0.5 rounded-xs bg-ink" style={{ left: `${(plan / max) * 100}%`, height: height + 6 }} />}
    </div>
  );
}

export function planNote(plan: number, actual: number) {
  if (actual > plan) return { text: plan ? `${dollars(actual - plan)} over` : `Not in the plan · ${dollars(actual)}`, over: true };
  return { text: `${dollars(plan - actual)} left`, over: false };
}

/** The W / J / split badge for who a bill or card belongs to. */
export function WhoDot({ who, size = 26 }: { who: FinWho; size?: number }) {
  const bg = who === P1 ? "var(--blue)" : who === P2 ? "var(--pink)" : "linear-gradient(90deg, var(--blue) 50%, var(--pink) 50%)";
  const label = who === P1 ? NAME1 : who === P2 ? NAME2 : "Both";
  return (
    <span
      title={label}
      aria-label={label}
      className="flex shrink-0 items-center justify-center rounded-pill px-1 text-[10px] font-semibold text-paper"
      style={{ minWidth: size, height: size, background: bg }}
    >
      {who === P1 ? INITIAL1 : who === P2 ? INITIAL2 : `${INITIAL1}${INITIAL2}`}
    </span>
  );
}

export const whoLabel = (who: FinWho) => (who === P1 ? NAME1 : who === P2 ? NAME2 : "Both");

/** A section heading with an optional link on the right. */
export function Heading({ title, href, link, right }: { title: string; href?: string; link?: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-baseline px-1 pt-6 pb-2">
      <h2 className="flex-1 text-[20px] font-semibold">{title}</h2>
      {right}
      {href && link && (
        <Link href={href} className="text-[15px] font-semibold text-accent">
          {link}
        </Link>
      )}
    </div>
  );
}

export { GroupLabel };

/** A plain row link with a chevron. */
export function LinkRow({ href, label, meta, icon }: { href: string; label: string; meta?: string; icon?: React.ReactNode }) {
  return (
    <Link href={href} className="flex min-h-12 items-center gap-3 px-3.5">
      {icon}
      <span className="flex-1 text-[16px] font-semibold">{label}</span>
      {meta && <span className="text-[14px] text-muted">{meta}</span>}
      <RowChevron />
    </Link>
  );
}

/** A labeled number field for sheets. */
export function MoneyField({
  label,
  value,
  onChange,
  placeholder = "0.00",
  prefix = "$",
  inputMode = "decimal",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  prefix?: string;
  inputMode?: "decimal" | "numeric" | "text";
}) {
  return (
    <label className="block rounded-lg bg-well px-3 py-2">
      <span className="block text-[11px] font-semibold tracking-[0.5px] text-muted uppercase">{label}</span>
      <span className="flex items-baseline gap-0.5">
        {prefix && <span className="text-[16px] font-semibold text-muted">{prefix}</span>}
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          inputMode={inputMode}
          className="w-full min-w-0 bare bg-transparent text-[16px] font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-muted"
        />
      </span>
    </label>
  );
}

/** "12.50" / "$1,200" typed → a number, or null when empty, or NaN when it isn't one. */
export function parseMoney(text: string): number | null {
  const t = text.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

export const moneyText = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

/** A one-number sheet: "Update balance", "Bills checking balance"… */
export function NumberSheet({
  title,
  label,
  start,
  hint,
  onSave,
  onClose,
}: {
  title: string;
  label: string;
  start: number | null;
  hint?: string;
  onSave: (n: number) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(moneyText(start));
  const n = parseMoney(text);
  return (
    <Sheet open onClose={onClose} title={title}>
      <form
        className="flex flex-col gap-2.5 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (n === null || Number.isNaN(n)) return;
          onSave(n);
          onClose();
        }}
      >
        <h2 className="text-center text-[17px] font-semibold">{title}</h2>
        <MoneyField label={label} value={text} onChange={setText} />
        {hint && <p className="px-1 text-[13px] text-muted">{hint}</p>}
        <button type="submit" disabled={n === null || Number.isNaN(n)} className="bg-accent hover:bg-accent-hover text-accent-ink mt-1 min-h-[50px] rounded-md text-[17px] font-semibold">
          Save
        </button>
      </form>
    </Sheet>
  );
}

// ---------- Receipts ----------

/** Signed links for the receipt photos still in Tagged. */
export function useReceiptUrls(list: Expense[]) {
  const { actions } = useStore();
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = list
    .filter((e) => e.receipt_path && !e.receipt_removed_at)
    .map((e) => e.receipt_path)
    .join(",");
  useEffect(() => {
    if (!key) return;
    let live = true;
    actions.photoUrls(key.split(",")).then((u) => live && setUrls(u));
    return () => {
      live = false;
    };
  }, [key, actions]);
  return urls;
}

/** Where an old receipt photo opens on the home server (over Tailscale), or null. */
export function serverPhotoUrl(base: string | null, e: Pick<Expense, "server_path">) {
  if (!base || !e.server_path) return null;
  return `${base.replace(/\/+$/, "")}/${e.server_path.split("/").map(encodeURIComponent).join("/")}`;
}

/** The small receipt thumbnail in a row: the photo, the paper tile, or a dashed box. */
export function ReceiptThumb({ e, url, w = 30, h = 38 }: { e: Expense; url?: string; w?: number; h?: number }) {
  if (!e.receipt_path && !e.server_path) return <span aria-hidden className="shrink-0 rounded-sm border-[1.5px] border-dashed border-overlay" style={{ width: w, height: h }} />;
  return (
    <span aria-hidden className="shrink-0 overflow-hidden rounded-xs bg-paper shadow-card" style={{ width: w, height: h }}>
      {url && !isPhotoOnServerOnly(e) && (
        // eslint-disable-next-line @next/next/no-img-element -- private, signed URLs
        <img loading="lazy" decoding="async" src={url} alt="" className="size-full object-cover" />
      )}
    </span>
  );
}

/** Rows of expenses: thumbnail, store, category · who · project, amount and date. */
export function ExpenseRows({
  list,
  categoryOf,
  colorOf,
  privateIds,
}: {
  list: Expense[];
  categoryOf: (e: Expense) => string;
  colorOf: (c: string) => string;
  /** Expenses on owner-only projects (for the other person) and on the other person's private projects,
   * shown without the store or project. */
  privateIds?: Set<string>;
}) {
  const { cards } = useStore();
  const urls = useReceiptUrls(list);
  return (
    <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
      {list.map((e) => {
        const hidden = privateIds?.has(e.id);
        const project = !hidden && e.card_id ? cards.find((c) => c.id === e.card_id) : null;
        const cat = categoryOf(e);
        const who = e.paid_by === P1 ? NAME1 : e.paid_by === P2 ? NAME2 : "";
        const sub = hidden ? (e.hidden ? ["Private", who].filter(Boolean).join(" · ") : `${NAME1} · private`) : [project?.title ?? cat, who].filter(Boolean).join(" · ");
        const row = (
          <>
            {hidden ? <span aria-hidden className="h-[38px] w-[30px] shrink-0 rounded-sm bg-well" /> : <ReceiptThumb e={e} url={e.receipt_path ? urls[e.receipt_path] : undefined} />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] font-semibold">{hidden ? "Private project" : e.store || cat}</span>
              <span className="flex items-center gap-1.5 truncate text-[13px] text-muted">
                <span className="size-2 shrink-0 rounded-pill" style={{ background: colorOf(cat) }} />
                <span className="truncate capitalize">{sub}</span>
              </span>
            </span>
            <span className="text-right">
              <span className="block text-[16px] font-semibold tabular-nums">{cents(e.amount)}</span>
              <span className="block text-[12px] text-muted">{new Date(`${e.spent_on}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
            </span>
          </>
        );
        return hidden ? (
          <div key={e.id} className="flex min-h-14 items-center gap-3 px-3.5">
            {row}
          </div>
        ) : (
          <Link key={e.id} href={`/finance/receipt/${e.id}`} className="flex min-h-14 items-center gap-3 px-3.5">
            {row}
          </Link>
        );
      })}
    </section>
  );
}

/** True on a computer-sized screen (1024px and up), where Finance shows side panels. */
export function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(min-width: 1024px)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => false,
  );
}

// ---------- Bill icons: a colored tile with an emoji per category,
// and a more exact emoji for common bills (electric, gas, water, internet...). ----------

const CATEGORY_LOOK: Record<string, { emoji: string; color: string }> = {
  house: { emoji: "🏠", color: "var(--blue)" },
  utilities: { emoji: "💡", color: "var(--yellow)" },
  insurance: { emoji: "🛡️", color: "var(--teal)" },
  vehicles: { emoji: "🚗", color: "var(--sapphire)" },
  loans: { emoji: "🏦", color: "var(--peach)" },
  storage: { emoji: "📦", color: "var(--flamingo)" },
  pets: { emoji: "🐾", color: "var(--pink)" },
  subscriptions: { emoji: "🔁", color: "var(--mauve)" },
  hunting: { emoji: "🎯", color: "var(--green)" },
};
const OTHER_LOOK = { emoji: "📄", color: "var(--subtle)" };

/** A bill's name → a more exact emoji, checked in order. */
const NAME_EMOJI: [RegExp, string][] = [
  [/haircut|barber/i, "💈"],
  [/nails?\b|manicure|pedicure/i, "💅"],
  [/lash|brow/i, "👁️"],
  [/extensions|hair\b|salon/i, "💇"],
  [/electric|power/i, "⚡"],
  [/natural gas|gas co|dominion|enbridge/i, "🔥"],
  [/water|city util|sewer|trash/i, "💧"],
  [/internet|wifi|directcom|fiber/i, "📶"],
  [/phone|at&t|verizon|t-mobile|iphone/i, "📱"],
  [/mortgage|rent/i, "🏠"],
  [/hoa/i, "🏘️"],
  [/filter|furnace|humidifier|uv bulb|vent/i, "🌀"],
  [/lawn|yard|sprinkler/i, "🌱"],
  [/applecare|insurance|geico/i, "🛡️"],
  [/gmc|truck|2500/i, "🛻"],
  [/rzr|atv|utv/i, "🏁"],
  [/taos|car\b|auto loan/i, "🚗"],
  [/student/i, "🎓"],
  [/storage|rv/i, "📦"],
  [/groom|vet|chewy|dog|cat|fi dog/i, "🐾"],
  [/music|spotify/i, "🎵"],
  [/peacock|netflix|hulu|disney|max\b|tv/i, "📺"],
  [/icloud|cloud/i, "☁️"],
  [/1password|password/i, "🔑"],
  [/claude|chatgpt/i, "🤖"],
  [/costco|walmart|amazon|prime/i, "🛒"],
  [/apple one/i, "🍎"],
  [/onx|map/i, "🗺️"],
  [/starlink/i, "🛰️"],
  [/garmin|inreach/i, "📡"],
  [/tactacam|camera/i, "📷"],
  [/application|points|license|tag\b/i, "🎟️"],
];

export function categoryLook(category: string) {
  return CATEGORY_LOOK[category.trim().toLowerCase()] ?? OTHER_LOOK;
}

export function billEmoji(name: string, category: string) {
  return NAME_EMOJI.find(([re]) => re.test(name))?.[1] ?? categoryLook(category).emoji;
}

/** Bills named after a company → that company's site, for its logo. */
const NAME_DOMAIN: [RegExp, string][] = [
  [/chewy/i, "chewy.com"],
  [/walmart/i, "walmart.com"],
  [/amazon|prime/i, "amazon.com"],
  [/costco/i, "costco.com"],
  [/at&t|\batt\b/i, "att.com"],
  [/directcom/i, "directcom.com"],
  [/geico/i, "geico.com"],
  [/bear river/i, "bearriverinsurance.com"],
  [/applecare|apple music|apple one|apple card|iphone/i, "apple.com"],
  [/icloud/i, "icloud.com"],
  [/gmc|denali/i, "gmc.com"],
  [/taos|\bvw\b|volkswagen/i, "vw.com"],
  [/rzr|polaris/i, "polaris.com"],
  [/claude/i, "claude.ai"],
  [/fi dog|tryfi/i, "tryfi.com"],
  [/peacock/i, "peacocktv.com"],
  [/1password/i, "1password.com"],
  [/onx/i, "onxmaps.com"],
  [/garmin|inreach/i, "garmin.com"],
  [/starlink/i, "starlink.com"],
  [/tactacam/i, "tactacam.com"],
  [/gohunt/i, "gohunt.com"],
  [/trello/i, "trello.com"],
  [/microsoft/i, "microsoft.com"],
  [/strava/i, "strava.com"],
  [/netflix/i, "netflix.com"],
  [/spotify/i, "spotify.com"],
  [/hulu/i, "hulu.com"],
  [/disney/i, "disneyplus.com"],
  [/verizon/i, "verizon.com"],
  [/t-mobile/i, "t-mobile.com"],
  [/capital one/i, "capitalone.com"],
  [/chase/i, "chase.com"],
  [/synchrony|denver mattress/i, "denvermattress.com"],
];

/** Bills named after a company → where that bill is looked after. Only the sure ones: a loan
 *  or an insurance bill named after a truck gets none (the lender isn't the truck maker). */
const NAME_SITE: [RegExp, string][] = [
  [/chewy/i, "https://www.chewy.com"],
  [/walmart/i, "https://www.walmart.com/plus"],
  [/amazon/i, "https://www.amazon.com/prime"],
  [/costco/i, "https://www.costco.com"],
  [/at&t|\batt\b/i, "https://www.att.com"],
  [/directcom/i, "https://www.directcom.com"],
  [/geico/i, "https://www.geico.com"],
  [/applecare/i, "https://mysupport.apple.com"],
  [/apple music/i, "https://music.apple.com"],
  [/apple one/i, "https://www.apple.com/apple-one/"],
  [/icloud/i, "https://www.icloud.com"],
  [/claude/i, "https://claude.ai/settings/billing"],
  [/fi dog|tryfi/i, "https://tryfi.com"],
  [/peacock/i, "https://www.peacocktv.com"],
  [/1password/i, "https://1password.com"],
  [/onx.*offroad/i, "https://www.onxmaps.com/offroad"],
  [/onx/i, "https://www.onxmaps.com/hunt"],
  [/inreach/i, "https://explore.garmin.com"],
  [/garmin/i, "https://www.garmin.com"],
  [/starlink/i, "https://www.starlink.com"],
  [/tactacam/i, "https://www.tactacam.com"],
  [/gohunt/i, "https://www.gohunt.com"],
  [/trello/i, "https://trello.com"],
  [/microsoft/i, "https://account.microsoft.com"],
  [/strava/i, "https://www.strava.com"],
  [/netflix/i, "https://www.netflix.com"],
  [/spotify/i, "https://www.spotify.com"],
  [/hulu/i, "https://www.hulu.com"],
  [/disney/i, "https://www.disneyplus.com"],
  [/verizon/i, "https://www.verizon.com"],
  [/t-mobile/i, "https://www.t-mobile.com"],
  [/capital one/i, "https://www.capitalone.com"],
  [/dedicated hunter|utah (hunt|fish|dwr)/i, "https://wildlife.utah.gov"],
  [/idaho.*(hunt|tag|license|bear|elk|deer|fish)/i, "https://idfg.idaho.gov"],
  [/(\baz\b|arizona).*(application|hunt|tag|draw)/i, "https://www.azgfd.com"],
  [/(\bnv\b|nevada).*(application|hunt|tag|draw)/i, "https://www.ndow.org"],
];

/** The website to fill in for a bill with a company's name, or null when it isn't a sure one. */
export const billSite = (name: string) => NAME_SITE.find(([re]) => re.test(name))?.[1] ?? null;

/** The company site for a bill's logo: its own website link first, else a known name. */
export function billDomain(name: string, link?: string | null) {
  if (link) {
    try {
      return new URL(link).hostname.replace(/^www\./, "");
    } catch {
      // Not a usable link; fall back to the name.
    }
  }
  return NAME_DOMAIN.find(([re]) => re.test(name))?.[1] ?? null;
}

/** A rounded tile for a bill: the company's logo when there is one (on white, with a thin ring in
 *  the category's color), otherwise its emoji on a tint of that color. A logo that won't load
 *  falls back to the emoji. Logos come from Google's public site-icon service, by domain only. */
export function BillIcon({ name, category, link, size = 36 }: { name: string; category: string; link?: string | null; size?: number }) {
  const { color } = categoryLook(category);
  const domain = billDomain(name, link);
  const [failed, setFailed] = useState<string | null>(null);
  if (domain && failed !== domain)
    return (
      <span
        aria-hidden
        className="flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-paper"
        style={{ width: size, height: size, boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${color} 45%, transparent)` }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`}
          alt=""
          width={Math.round(size * 0.62)}
          height={Math.round(size * 0.62)}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(domain)}
          className="rounded-xs object-contain"
        />
      </span>
    );
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-md"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.52), background: `color-mix(in srgb, ${color} 18%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 30%, transparent)` }}
    >
      {billEmoji(name, category)}
    </span>
  );
}
