"use client";

// The two buttons beside a list's title:
// Group and sort (Group by ›, Sort by ›, and Order › on Today and Upcoming) and ••• More (View,
// Hide completed, Show deleted, View options ›, Add section, Share, List activities, Print ›). Each submenu opens to the side of the menu, or in its
// place when there isn't room (a phone).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Dots } from "@/components/ios";
import { AREA_GROUPS, GROUPS, ORDER_LISTS, SORTS, useListView, type GroupBy, type ListView, type SortBy } from "@/lib/list-view";

export type Sub = { key: string; items: SubItem[] };
export type SubItem = { label: string; checked?: boolean; onClick: () => void; heading?: string; divider?: boolean };

function Check() {
  return (
    <svg viewBox="0 0 24 24" className="size-[17px] text-accent" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}
function Chevron() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 text-overlay" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

const SORT_GLYPH = (
  <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 6h13M3 12h9M3 18h5" />
    <path d="M18 9v11M15 17l3 3 3-3" />
  </svg>
);
const VIEW_GLYPH: Record<string, React.ReactNode> = {
  list: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  kanban: (
    <>
      <rect x="3" y="3" width="5" height="18" rx="1.5" />
      <rect x="10" y="3" width="5" height="12" rx="1.5" />
      <rect x="17" y="3" width="4" height="15" rx="1.5" />
    </>
  ),
  timeline: <path d="M3 6h9M7 12h11M5 18h8M3 3v18" />,
};

/** One button with a menu and side submenus. `rows` draws the main menu. */
export function MenuButton({
  label,
  icon,
  rows,
  subs,
}: {
  label: string;
  icon: React.ReactNode;
  rows: (open: (key: string) => void, sub: string | null, close: () => void) => React.ReactNode;
  subs: Sub[];
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const [sub, setSub] = useState<string | null>(null);
  const close = () => {
    setAt(null);
    setSub(null);
  };
  useEffect(() => {
    if (!at) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (sub ? setSub(null) : close());
    const onResize = () => close();
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [at, sub]);
  const W = 236;
  // Room for a submenu beside the menu? Otherwise it takes the menu's place.
  const right = !!at && at.left + W * 2 + 16 < window.innerWidth;
  const left = !!at && at.left - W - 6 >= 8;
  const beside = right || left;
  const current = subs.find((s) => s.key === sub);
  const subPanel = current && (
    <div role="menu" aria-label={current.key} className="menu" style={{ top: at!.top, left: right ? at!.left + W + 6 : left ? at!.left - W - 6 : at!.left, width: W }}>
      {!beside && (
        <button type="button" onClick={() => setSub(null)}>
          <span className="text-muted">‹</span> Back
        </button>
      )}
      {current.items.map((it, i) => (
        <div key={`${i}${it.label}`}>
          {it.divider && <hr />}
          {it.heading && <div className="label">{it.heading}</div>}
          <button
            type="button"
            role="menuitemradio"
            aria-checked={!!it.checked}
            onClick={() => {
              it.onClick();
              close();
            }}
          >
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {it.checked && <Check />}
          </button>
        </div>
      ))}
    </div>
  );
  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={!!at}
        onClick={() => {
          if (at) return close();
          const r = btn.current!.getBoundingClientRect();
          setAt({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - W - 8)) });
        }}
        className={`flex size-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface hover:text-ink lg:size-8 ${at ? "bg-surface text-ink" : ""}`}
      >
        {icon}
      </button>
      {at &&
        createPortal(
          <>
            <button type="button" aria-label="Close menu" tabIndex={-1} className="bare fixed inset-0 z-[59] cursor-default" onClick={close} />
            {(beside || !current) && (
              <div role="menu" aria-label={label} className="menu" style={{ top: at.top, left: at.left, width: W }}>
                {rows(setSub, sub, close)}
              </div>
            )}
            {subPanel}
          </>,
          document.body,
        )}
    </>
  );
}

export function SubRow({ label, value, on, onOpen }: { label: string; value?: string; on: boolean; onOpen: () => void }) {
  return (
    <button type="button" aria-haspopup="menu" className={on ? "on" : ""} onClick={onOpen} onMouseEnter={onOpen}>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {value && <span className="text-[12.5px] text-muted">{value}</span>}
      <Chevron />
    </button>
  );
}

/** One row of the More menu that isn't built yet (Show deleted, Add section). */
function Soon({ label, onHover }: { label: string; onHover: () => void }) {
  return (
    <button type="button" aria-disabled="true" title="Coming later" onMouseEnter={onHover} onClick={(e) => e.preventDefault()} className="cursor-default opacity-50">
      <span className="flex-1">{label}</span>
      <span className="text-[11.5px] text-muted">Soon</span>
    </button>
  );
}

export type MoreItem = { label: string; icon?: React.ReactNode; onClick: () => void };

/**
 * Group and sort, then ••• More, for one list (the owner's list, 2026-11-12). `onPrint` prints the
 * list as shown, `onShare` shares it, `onActivities` opens List activities. An Area passes
 * `area` (its Group by has no List or Area) and its own actions as `extra`, which sit at the
 * bottom of More (they used to be the ••• by its name).
 */
export function ListViewMenus({
  list,
  onPrint,
  onShare,
  onActivities,
  area = false,
  extra = [],
  extraLabel,
  groupChoices,
  sortChoices,
  groupList,
}: {
  list: string;
  onPrint: (withContent: boolean) => void;
  onShare: () => void;
  onActivities: () => void;
  area?: boolean;
  extra?: MoreItem[];
  extraLabel?: string;
  /** Only these Group by / Sort by choices (the Inbox has fewer). */
  groupChoices?: GroupBy[];
  sortChoices?: SortBy[];
  /** A list's own Group by choices (Work's). */
  groupList?: { value: GroupBy; label: string }[];
}) {
  const { view, set, reset } = useListView(list);
  const groups = (groupList ?? (area ? AREA_GROUPS : GROUPS)).filter((g) => !groupChoices || groupChoices.includes(g.value));
  const sorts = SORTS.filter((s) => !sortChoices || sortChoices.includes(s.value));
  const withOrder = ORDER_LISTS.includes(list);
  const name = (arr: { value: string; label: string }[], v: string) => arr.find((x) => x.value === v)?.label ?? "";
  const orderLabel = (v: ListView) => (v.sort === "title" ? (v.order === "asc" ? "A to Z" : "Z to A") : v.order === "asc" ? "Oldest first" : "Newest first");
  const group: Sub = { key: "Group by", items: groups.map((g) => ({ label: g.label, checked: view.group === g.value, onClick: () => set({ group: g.value }) })) };
  const orderItems: SubItem[] = [
    { label: orderLabel({ ...view, order: "asc" }), checked: view.order === "asc", onClick: () => set({ order: "asc" }) },
    { label: orderLabel({ ...view, order: "desc" }), checked: view.order === "desc", onClick: () => set({ order: "desc" }) },
  ];
  const sort: Sub = { key: "Sort by", items: sorts.map((s) => ({ label: s.label, checked: view.sort === s.value, onClick: () => set({ sort: s.value }) })) };
  const order: Sub = { key: "Order", items: orderItems };
  const options: Sub = {
    key: "View options",
    items: [
      { label: "Show details", checked: view.details, onClick: () => set({ details: !view.details }) },
      { divider: true, label: view.custom ? "Back to the list's own layout" : "Using the list's own layout", checked: !view.custom, onClick: reset },
    ],
  };
  const print: Sub = {
    key: "Print",
    items: [
      { label: "Title only", onClick: () => onPrint(false) },
      { label: "Title and content", onClick: () => onPrint(true) },
    ],
  };
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <MenuButton
        label="Group and sort"
        icon={SORT_GLYPH}
        subs={withOrder ? [group, sort, order] : [group, sort]}
        rows={(open, sub) => (
          <>
            <SubRow label="Group by" value={name(groups, view.group)} on={sub === "Group by"} onOpen={() => open("Group by")} />
            <SubRow label="Sort by" value={name(sorts, view.sort)} on={sub === "Sort by"} onOpen={() => open("Sort by")} />
            {withOrder && <SubRow label="Order" value={orderLabel(view)} on={sub === "Order"} onOpen={() => open("Order")} />}
          </>
        )}
      />
      <MenuButton
        label="More"
        icon={<Dots width={17} />}
        subs={[options, print]}
        rows={(open, sub, close) => (
          <>
            <div className="label">View</div>
            <div className="grid grid-cols-3 gap-1.5 px-1.5 pt-0.5 pb-1.5" onMouseEnter={() => open("")}>
              {(["list", "kanban", "timeline"] as const).map((k) => (
                <div
                  key={k}
                  title={k === "list" ? "List" : "Coming later"}
                  aria-disabled={k !== "list"}
                  className={`flex h-14 flex-col items-center justify-center gap-1 rounded-sm border text-[12.5px] capitalize ${
                    k === "list" ? "border-accent bg-accent-soft text-ink" : "border-line-soft text-overlay"
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
                    {VIEW_GLYPH[k]}
                  </svg>
                  {k}
                </div>
              ))}
            </div>
            <hr />
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={view.hideDone}
              disabled={list === "logbook"}
              onMouseEnter={() => open("")}
              onClick={() => {
                set({ hideDone: !view.hideDone });
                close();
              }}
              className={list === "logbook" ? "opacity-50" : ""}
            >
              <span className="flex-1">Hide completed</span>
              {view.hideDone && <Check />}
            </button>
            <Soon label="Show deleted" onHover={() => open("")} />
            <SubRow label="View options" on={sub === "View options"} onOpen={() => open("View options")} />
            <hr />
            <Soon label="Add section" onHover={() => open("")} />
            {(
              [
                ["Share", onShare],
                ["List activities", onActivities],
              ] as const
            ).map(([label, act]) => (
              <button
                key={label}
                type="button"
                onMouseEnter={() => open("")}
                onClick={() => {
                  close();
                  act();
                }}
              >
                {label}
              </button>
            ))}
            <SubRow label="Print" on={sub === "Print"} onOpen={() => open("Print")} />
            {extra.length > 0 && (
              <>
                <hr />
                {extraLabel && <div className="label">{extraLabel}</div>}
                {extra.map((it) => (
                  <button
                    key={it.label}
                    type="button"
                    onMouseEnter={() => open("")}
                    onClick={() => {
                      close();
                      it.onClick();
                    }}
                  >
                    {it.icon && <span className="flex w-5 shrink-0 justify-center text-muted">{it.icon}</span>}
                    <span className="flex-1">{it.label}</span>
                  </button>
                ))}
              </>
            )}
          </>
        )}
      />
    </div>
  );
}
