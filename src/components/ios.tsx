"use client";

// Small shared pieces of the Tagged 3 look: plain iOS rows, labels,
// pies, date labels and person badges. Colors are the --ios-* tokens in globals.css; the
// button color is still each person's own (--accent, lens-fill).
import { P1, P2, INITIAL1, INITIAL2 } from "@/lib/people";
import Link from "next/link";
import { daysFromToday, fromISO, shortDate } from "@/lib/dates";
import { personName, type Card, type Folder, type InboxItem, type Person } from "@/lib/types";

/** A small progress pie: how much of a project's checklist is done. */
export function Pie({
  fraction,
  late = false,
  done = false,
  size = 22,
  color,
}: {
  fraction: number;
  late?: boolean;
  done?: boolean;
  size?: number;
  color?: string;
}) {
  const c = color ?? (late ? "var(--err)" : done ? "var(--ok)" : "var(--accent)");
  let d = "";
  if (fraction >= 0.999) d = "M11 3.5 A7.5 7.5 0 1 1 10.99 3.5 Z";
  else if (fraction > 0) {
    const a = fraction * 2 * Math.PI;
    const x = 11 + 7.5 * Math.sin(a);
    const y = 11 - 7.5 * Math.cos(a);
    d = `M11 11 L11 3.5 A7.5 7.5 0 ${fraction > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`;
  }
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" className="shrink-0" aria-hidden>
      <circle cx="11" cy="11" r="9.5" fill="none" stroke={c} strokeWidth="1.8" />
      {d && <path d={d} fill={c} />}
    </svg>
  );
}

/** How many steps (or sub-tasks) are left, in a small gray outlined square right after a title,
 *  like Things. A solid gray edge so it shows in dark mode too. */
export function CountSquare({ n, label }: { n: number; label: string }) {
  return (
    <span
      className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center self-center rounded-xs border border-overlay px-[4px] text-[12px] font-semibold text-muted tabular-nums lg:h-5 lg:min-w-5 lg:text-[13px]"
      aria-label={label}
    >
      {n}
    </span>
  );
}

export type DueTone = "late" | "soon" | "later";

/** How a project's due date reads in a row: a red "3d late" pill, amber "Fri", or plain "Nov 30". */
export function dueBits(card: Pick<Card, "due_date" | "status">): { text: string; tone: DueTone } | null {
  if (!card.due_date || card.status === "done") return null;
  const days = daysFromToday(card.due_date);
  if (days < 0) return { text: `${-days}d late`, tone: "late" };
  if (days < 7)
    return {
      text: days === 0 ? "Today" : days === 1 ? "Tomorrow" : fromISO(card.due_date).toLocaleDateString("en-US", { weekday: "short" }),
      tone: "soon",
    };
  return { text: shortDate(card.due_date), tone: "later" };
}

export function DueLabel({ text, tone }: { text: string; tone: DueTone }) {
  if (tone === "late")
    return <span className="rounded-md bg-err px-[7px] py-0.5 text-[12px] font-semibold whitespace-nowrap text-accent-ink">{text}</span>;
  if (tone === "soon") return <span className="text-[13px] font-semibold whitespace-nowrap text-warn">{text}</span>;
  return <span className="text-[13px] whitespace-nowrap text-muted">{text}</span>;
}

/** The round person badge: W blue, J pink, both split blue and pink. */
export function WhoBadge({ assignee, size = 22 }: { assignee: Card["assignee"]; size?: number }) {
  if (!assignee) return null;
  const bg =
    assignee === P1
      ? "var(--blue)"
      : assignee === P2
        ? "var(--pink)"
        : "linear-gradient(90deg, var(--blue) 50%, var(--pink) 50%)";
  return (
    <span
      title={assignee === "both" ? "Both" : personName(assignee)}
      aria-label={assignee === "both" ? "Both" : personName(assignee)}
      className="flex shrink-0 items-center justify-center rounded-pill px-[5px] text-[11px] font-semibold text-paper"
      style={{ minWidth: size, height: size, background: bg }}
    >
      {assignee === P1 ? INITIAL1 : assignee === P2 ? INITIAL2 : `${INITIAL1} ${INITIAL2}`}
    </span>
  );
}

/** One person's solid initial avatar (the Home person pill, Paid by, History). */
export function Avatar({ person, size = 26, dim = false, ring = false }: { person: Person; size?: number; dim?: boolean; ring?: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-pill font-semibold text-paper ${ring ? "border-2 border-[var(--surface)]" : ""}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.46),
        background: person === P1 ? "var(--blue)" : "var(--pink)",
        opacity: dim ? 0.55 : 1,
      }}
    >
      {person === P1 ? INITIAL1 : INITIAL2}
    </span>
  );
}

/** A colored group label (DOING, LATE, THIS WEEK…) with an optional count. */
export function GroupLabel({
  label,
  count,
  tone = "text-muted",
  right,
  className = "",
}: {
  label: string;
  count?: number | string;
  tone?: string;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-baseline gap-2 px-1.5 pt-4 pb-2 ${className}`}>
      <span className={`on-bg text-[13px] font-semibold ${tone}`}>{label}</span>
      {count !== undefined && <span className="on-bg-muted text-[13px] text-muted">{count}</span>}
      {right && <span className="ml-auto">{right}</span>}
    </div>
  );
}

/** A segmented control that shares the width evenly: the shared theme's .segmented. */
export function IosSegmented<T extends string>({
  value,
  options,
  onChange,
  className = "",
  label,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  className?: string;
  label?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`segmented flex ${className}`}
    >
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={`min-w-0 whitespace-nowrap ${v === value ? "on" : ""}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** The "‹ House" back pill at the top of a page. */
export function BackPill({ href, label, onClick, keep = false }: { href?: string; label: string; onClick?: () => void; keep?: boolean }) {
  // Just the round ‹; the name is for screen readers. Hidden on a
  // computer, like Things, where the menu gets you around; `keep`
  // shows it there too, on screens the menu can't take you back from.
  const cls = `flex size-9 shrink-0 items-center justify-center rounded-pill bg-surface text-accent ${keep ? "" : "lg:hidden"}`;
  const body = (
    <svg width="10" height="17" viewBox="0 0 11 18" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8.5 2L2 9l6.5 7" />
    </svg>
  );
  const name = `Back to ${label}`;
  return href ? (
    <Link href={href} aria-label={name} title={name} className={cls}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} aria-label={name} title={name} className={cls}>
      {body}
    </button>
  );
}

/** Three dots drawn as a picture, so they look the same on an iPhone, a Mac and Windows
 *  (the ⋯ and ••• characters come out a different size and weight in each system font). */
export function Dots({ width = 16 }: { width?: number }) {
  return (
    <svg width={width} height={(width * 6) / 20} viewBox="0 0 20 6" fill="currentColor" aria-hidden>
      <circle cx="3" cy="3" r="2.4" />
      <circle cx="10" cy="3" r="2.4" />
      <circle cx="17" cy="3" r="2.4" />
    </svg>
  );
}

/** The round ⋯ button next to a back pill. */
export function MoreCircle({ label = "More", onClick, href }: { label?: string; onClick?: () => void; href?: string }) {
  const cls = "flex size-9 shrink-0 items-center justify-center rounded-pill bg-surface text-accent";
  const dots = <Dots />;
  return href ? (
    <Link href={href} aria-label={label} className={cls}>
      {dots}
    </Link>
  ) : (
    <button type="button" aria-label={label} onClick={onClick} className={cls}>
      {dots}
    </button>
  );
}

/** A date box: the month over the day, red when late, amber today, accent otherwise. */
export function DateBox({ iso, tone }: { iso: string; tone: "late" | "today" | "plain" }) {
  const d = fromISO(iso);
  const cls =
    tone === "late" ? "bg-err-soft text-err" : tone === "today" ? "bg-warn-soft text-warn" : "bg-accent-soft text-accent";
  return (
    <span className={`flex size-[42px] shrink-0 flex-col items-center justify-center rounded-md ${cls}`} aria-hidden>
      <span className="text-[10px] font-semibold uppercase">{d.toLocaleDateString("en-US", { month: "short" })}</span>
      <span className="text-[17px] leading-[19px] font-semibold">{d.getDate()}</span>
    </span>
  );
}

/** An empty check circle (1.6px ring); `next` makes it the 2px accent ring. */
export function RingCheck({
  label,
  onClick,
  size = 24,
  next = false,
  done = false,
}: {
  label: string;
  onClick: () => void;
  size?: number;
  next?: boolean;
  done?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={done}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
      className="relative flex shrink-0 items-center justify-center rounded-pill before:absolute before:-inset-2.5 before:content-['']"
      style={{
        width: size,
        height: size,
        border: done ? "0" : next ? "2px solid var(--accent)" : "1.6px solid var(--overlay)",
        background: done ? "var(--ok)" : "transparent",
      }}
    >
      {done && (
        <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none" stroke="var(--accent-ink)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
    </button>
  );
}

/** An Area's color, by its place in the Areas list. */
export function areaColor(folders: Folder[], id: string | null | undefined) {
  if (!id) return "var(--muted)";
  const sorted = [...folders].sort((a, b) => a.position - b.position);
  const i = sorted.findIndex((f) => f.id === id);
  return i < 0 ? "var(--muted)" : `var(--area-${i % 4})`;
}

/** The small square Area chip (its emoji when it has one). */
export function AreaChip({ folder, color, size = 14 }: { folder: Folder | undefined; color: string; size?: number }) {
  if (folder?.emoji)
    return (
      <span aria-hidden className="inline-flex shrink-0 items-center justify-center leading-none" style={{ width: size + 4, height: size + 4, fontSize: size + 2 }}>
        {folder.emoji}
      </span>
    );
  return <span aria-hidden className="shrink-0" style={{ width: size, height: size, borderRadius: size * 0.29, background: color }} />;
}

/** The chevron at the end of a link row. */
export function RowChevron() {
  return (
    <svg width="7" height="12" viewBox="0 0 8 13" fill="none" stroke="var(--muted)" strokeWidth="2.2" strokeLinecap="round" className="shrink-0" aria-hidden>
      <path d="M1.5 1.5l5 5-5 5" />
    </svg>
  );
}

// The smart lists' icons, like Things: flat colored glyphs with
// no circle behind them. Inner details are a see-through dark cut so they work in both themes.
const CUT = "color-mix(in srgb, var(--shade) 38%, transparent)";
const GLYPHS: Record<string, React.ReactNode> = {
  inbox: (
    <>
      <rect x="2.5" y="3.5" width="19" height="17" rx="3.5" fill="currentColor" />
      <path d="M5.5 6.5h13v6h-3.6l-1.2 2.4h-3.4l-1.2-2.4H5.5z" fill={CUT} />
    </>
  ),
  today: <path fill="currentColor" d="M12 2.2l2.95 6 6.6.95-4.78 4.65 1.13 6.57L12 17.27l-5.9 3.1 1.13-6.57L2.45 9.15l6.6-.95z" />,
  upcoming: (
    <>
      <rect x="2.5" y="3.5" width="19" height="17.5" rx="3.5" fill="currentColor" />
      <rect x="5" y="2" width="2.4" height="4" rx="1.2" fill="currentColor" />
      <rect x="16.6" y="2" width="2.4" height="4" rx="1.2" fill="currentColor" />
      <g fill={CUT}>
        <rect x="5.5" y="9.5" width="3" height="2.2" rx=".6" />
        <rect x="10.5" y="9.5" width="3" height="2.2" rx=".6" />
        <rect x="15.5" y="9.5" width="3" height="2.2" rx=".6" />
        <rect x="5.5" y="13.8" width="3" height="2.2" rx=".6" />
        <rect x="10.5" y="13.8" width="3" height="2.2" rx=".6" />
        <rect x="15.5" y="13.8" width="3" height="2.2" rx=".6" />
      </g>
    </>
  ),
  anytime: (
    <g fill="currentColor">
      <path d="M12 2.5l9.5 5-9.5 5-9.5-5z" />
      <path d="M4.3 11.2l7.7 4.05 7.7-4.05 1.8.95-9.5 5-9.5-5z" opacity=".75" />
      <path d="M4.3 15.4l7.7 4.05 7.7-4.05 1.8.95-9.5 5-9.5-5z" opacity=".5" />
    </g>
  ),
  someday: (
    <>
      <rect x="2" y="3.5" width="20" height="5" rx="1.4" fill="currentColor" />
      <path d="M3.5 9.5h17v9.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" fill="currentColor" />
      <rect x="8.5" y="12" width="7" height="2.4" rx="1.2" fill={CUT} />
    </>
  ),
  // The Eisenhower Matrix: four squares, like TickTick's.
  matrix: (
    <g fill="currentColor">
      <rect x="2.5" y="2.5" width="8.6" height="8.6" rx="2.2" />
      <rect x="12.9" y="2.5" width="8.6" height="8.6" rx="2.2" opacity=".75" />
      <rect x="2.5" y="12.9" width="8.6" height="8.6" rx="2.2" opacity=".75" />
      <rect x="12.9" y="12.9" width="8.6" height="8.6" rx="2.2" opacity=".5" />
    </g>
  ),
  logbook: (
    <>
      <path d="M6 2.5h11.5A2.5 2.5 0 0 1 20 5v16.5H6.5A2.5 2.5 0 0 1 4 19V4.5a2 2 0 0 1 2-2z" fill="currentColor" />
      <path d="M8 12.3l2.6 2.6 5.2-5.6" fill="none" stroke={CUT} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  maintenance: (
    <path
      fill="currentColor"
      d="M15.2 2.6a5.5 5.5 0 0 0-5.9 7.2L2.9 16.2a2.4 2.4 0 0 0 0 3.4l1.5 1.5a2.4 2.4 0 0 0 3.4 0l6.4-6.4a5.5 5.5 0 0 0 7.2-5.9l-3.3 3.3-3.2-.6-.6-3.2z"
    />
  ),
  calendar: (
    <>
      <circle cx="12" cy="12" r="9.5" fill="currentColor" />
      <path d="M12 6.8V12l3.4 2.1" fill="none" stroke={CUT} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  review: (
    <>
      <circle cx="12" cy="12" r="9.5" fill="currentColor" />
      <path d="M7.5 12a4.5 4.5 0 1 0 1.4-3.3M7.6 6.3v2.9h2.9" fill="none" stroke={CUT} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  spending: (
    <>
      <circle cx="12" cy="12" r="9.5" fill="currentColor" />
      <path
        d="M12 6v12M14.8 8.8c0-1-1.3-1.8-2.8-1.8s-2.8.8-2.8 1.8 1.3 1.6 2.8 1.9 2.8.9 2.8 1.9-1.3 1.9-2.8 1.9-2.8-.8-2.8-1.9"
        fill="none"
        stroke={CUT}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </>
  ),
};

GLYPHS.finance = GLYPHS.spending;
GLYPHS.meals = (
  <>
    <circle cx="12" cy="12" r="9.5" fill="currentColor" />
    <path d="M9 6.5v4.5M7.6 6.5v3a1.4 1.4 0 0 0 2.8 0v-3M9 11v6.5M15.6 17.5v-11c-1.3.7-2 2.2-2 4.2v1.8h2" fill="none" stroke={CUT} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </>
);

export const LIST_ICON_COLOR: Record<string, string> = {
  inbox: "var(--blue)",
  today: "var(--yellow)",
  upcoming: "var(--red)",
  anytime: "var(--teal)",
  someday: "var(--rosewater)",
  logbook: "var(--green)",
  matrix: "var(--maroon)",
  maintenance: "var(--peach)",
  calendar: "var(--sky)",
  review: "var(--mauve)",
  spending: "var(--green)",
  finance: "var(--green)",
  meals: "var(--peach)",
};

/** A smart list's icon, like Things: a flat colored glyph (no circle behind it). */
export function ListIcon({ list, size = 26 }: { list: keyof typeof LIST_ICON_COLOR | string; size?: number }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className="shrink-0"
      style={{ color: LIST_ICON_COLOR[list] ?? "var(--subtle)" }}
    >
      {GLYPHS[list]}
    </svg>
  );
}

/** Where an Inbox capture came from: its label and tile color (Personal's and Work's Inbox). */
export const SOURCE: Record<InboxItem["source"], { label: string; color: string }> = {
  iphone: { label: "iPhone", color: "var(--src-iphone)" },
  brave: { label: "Brave", color: "var(--src-brave)" },
  email: { label: "Email", color: "var(--src-email)" },
  receipt: { label: "Scan Receipt", color: "var(--src-receipt)" },
  app: { label: "Tagged", color: "var(--src-app)" },
  drift: { label: "Drift", color: "var(--src-drift)" },
  updraft: { label: "Updraft", color: "var(--src-updraft)" },
  ai: { label: "AI", color: "var(--src-ai)" },
  voice: { label: "Voice", color: "var(--src-voice)" },
};

/** The rounded tile for an Inbox capture's source (iPhone, Brave, Email, Scan Receipt, Tagged). */
export function SourceTile({ source, size = 36 }: { source: InboxItem["source"]; size?: number }) {
  const s = SOURCE[source] ?? SOURCE.app;
  const glyph =
    source === "iphone" ? (
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" fill="none" stroke="var(--accent-ink)" strokeWidth="2.2" />
    ) : source === "brave" ? (
      <g fill="none" stroke="var(--accent-ink)" strokeWidth="2.2" strokeLinecap="round">
        <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
        <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
      </g>
    ) : source === "email" ? (
      <g fill="none" stroke="var(--accent-ink)" strokeWidth="2.2" strokeLinejoin="round">
        <rect x="3" y="5.5" width="18" height="13" rx="2" />
        <path d="M3.5 6.5L12 13l8.5-6.5" />
      </g>
    ) : source === "drift" ? (
      // A page with a folded corner (Drift, the notes app).
      <path fill="none" stroke="var(--accent-ink)" strokeWidth="2.2" strokeLinejoin="round" d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6" />
    ) : source === "updraft" || source === "voice" ? (
      // A microphone (Updraft dictation, or voice capture on the AI page).
      <g fill="none" stroke="var(--accent-ink)" strokeWidth="2.2" strokeLinecap="round">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
      </g>
    ) : source === "ai" ? (
      // A sparkle.
      <path fill="var(--accent-ink)" d="M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9zM18.5 15l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z" />
    ) : source === "receipt" ? (
      <path fill="none" stroke="var(--accent-ink)" strokeWidth="2.2" strokeLinejoin="round" d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z" />
    ) : (
      <path fill="none" stroke="var(--accent-ink)" strokeWidth="2.6" strokeLinecap="round" d="M12 5v14M5 12h14" />
    );
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center"
      style={{ width: size, height: size, borderRadius: size * 0.28, background: s.color }}
    >
      <svg width={size / 2} height={size / 2} viewBox="0 0 24 24">
        {glyph}
      </svg>
    </span>
  );
}
