"use client";

// Saved filters' screens (2026-11-13; `src/lib/saved-filters.ts`): the filter page (its rows, ✎
// Edit), the editor (name, emoji, Lists, Categories, Priority, Date, For, Words, Show done),
// and the rows for the Tasks menu and the phone Home.
import { P1, P2, NAME1, NAME2 } from "@/lib/people";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CountSquare, DueLabel, Pie, dueBits } from "@/components/ios";
import { AreaPicker, Chip } from "@/components/project/matrix";
import { PrivateMark } from "@/components/project/private-mark";
import { Scrim } from "@/components/scrim";
import { useDoubleTap } from "@/lib/double-tap";
import { DATE_RULES, PRIORITIES, type DateRule, type PriorityKey } from "@/lib/matrix";
import { deleteFilter, fitsFilter, saveFilter, useSavedFilters, type FilterRules, type SavedFilter } from "@/lib/saved-filters";
import { stepsFor, useStore } from "@/lib/store";
import type { Card } from "@/lib/types";

const FUNNEL = "M4 5h16l-6 7.5V19l-4 1v-7.5z";
export const filterHref = (id: string) => `/projects?l=filter&id=${id}`;

export function FilterIcon({ emoji, size = 22 }: { emoji?: string | null; size?: number }) {
  if (emoji) return <span style={{ fontSize: size * 0.8, width: size }} className="inline-flex justify-center leading-none" aria-hidden>{emoji}</span>;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="var(--teal)" strokeWidth="1.9" strokeLinejoin="round" aria-hidden>
      <path d={FUNNEL} />
    </svg>
  );
}

/** The cards a filter shows, newest due first. */
export function useFilterCards(f: SavedFilter | undefined) {
  const { cards, cardCategories } = useStore();
  if (!f) return [];
  const cats = new Map<string, string[]>();
  for (const cc of cardCategories) cats.set(cc.card_id, [...(cats.get(cc.card_id) ?? []), cc.category_id]);
  return cards
    .filter((c) => fitsFilter(c, f.rules, cats.get(c.id) ?? []))
    .sort((a, b) => (a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0) || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.position - b.position);
}

export function FilterPage({ id, onToast }: { id: string | null; onToast: (label: string, undo: () => void) => void }) {
  const { list, ready } = useSavedFilters();
  const f = list.find((x) => x.id === id);
  const rows = useFilterCards(f);
  const [editing, setEditing] = useState(false);
  const { items, folders, actions } = useStore();
  const { tap, lit } = useDoubleTap();
  const router = useRouter();
  if (!ready) return <p className="mt-6 text-muted">Saved filters show up once their database change is applied.</p>;
  if (!f) return <p className="mt-6 text-muted">That filter is gone.</p>;
  return (
    <>
      <div className="mt-1 flex items-center gap-2.5">
        <FilterIcon emoji={f.emoji} size={30} />
        <h1 className="min-w-0 flex-1 truncate text-[28px] font-semibold">{f.name}</h1>
        <span className="text-[14px] text-muted tabular-nums">{rows.length}</span>
        <button type="button" onClick={() => setEditing(true)} className="btn">
          Edit
        </button>
      </div>
      <div className="mt-3 flex flex-col">
        {rows.map((c: Card) => {
          const st = stepsFor(items, c.id);
          const left = st.filter((x) => !x.done).length;
          const due = dueBits(c);
          const done = c.status === "done";
          const area = folders.find((x) => x.id === c.folder_id);
          return (
            <div key={c.id} className={`flex h-11 items-center gap-[9px] rounded-sm px-2 lg:h-[35px] ${lit === c.id ? "bg-accent-soft" : ""}`}>
              <button
                type="button"
                aria-label={done ? `Bring back ${c.title}` : `Mark ${c.title} done`}
                onClick={() => {
                  const from = c.status;
                  actions.moveCard(c.id, done ? "todo" : "done");
                  onToast(done ? `${c.title} is back` : `${c.title} done`, () => actions.moveCard(c.id, from));
                }}
              >
                <Pie fraction={done ? 1 : st.length ? st.filter((x) => x.done).length / st.length : 0} late={due?.tone === "late"} size={18} />
              </button>
              <button type="button" onClick={(e) => tap(e, c.id, () => router.push(`/projects/${c.id}`), "project")} className={`flex min-w-0 flex-1 items-center gap-2 self-stretch text-left ${done ? "text-muted line-through" : ""}`}>
                <span className="min-w-0 truncate text-[16px] font-semibold capitalize lg:text-[15px]">{c.title}</span>
                {left > 0 && !done && <CountSquare n={left} label={`${left} steps left`} />}
              </button>
              <PrivateMark card={c} />
              {area && <span className="hidden truncate text-[12.5px] text-muted sm:inline">{area.emoji ? `${area.emoji} ` : ""}{area.name}</span>}
              {due && !done && <DueLabel {...due} />}
            </div>
          );
        })}
      </div>
      {editing && <FilterEditor filter={f} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} onDeleted={() => router.push("/projects?l=today")} />}
    </>
  );
}

const PERSONS: { value: NonNullable<FilterRules["person"]>; label: string }[] = [
  { value: "all", label: "Anyone" },
  { value: P1, label: NAME1 },
  { value: P2, label: NAME2 },
  { value: "both", label: "Both" },
  { value: "none", label: "Nobody" },
];

export function FilterEditor({ filter, onClose, onSaved, onDeleted }: { filter?: SavedFilter; onClose: () => void; onSaved: (id: string) => void; onDeleted?: () => void }) {
  const { folders, categories, categoriesReady } = useStore();
  const { ready } = useSavedFilters();
  const [name, setName] = useState(filter?.name ?? "");
  const [emoji, setEmoji] = useState(filter?.emoji ?? "");
  const [r, setR] = useState<FilterRules>(filter?.rules ?? { date: "all", person: "all" });
  const set = (p: Partial<FilterRules>) => setR((x) => ({ ...x, ...p }));
  const toggle = <T extends string>(list: T[] | null | undefined, v: T) => {
    const on = !!list?.includes(v);
    const next = on ? (list ?? []).filter((x) => x !== v) : [...(list ?? []), v];
    return next.length ? next : null;
  };
  const save = async () => {
    const id = filter?.id ?? crypto.randomUUID();
    const ok = await saveFilter({ id, name: name.trim(), emoji: emoji.trim() || null, rules: r }, !filter);
    if (ok) onSaved(id);
  };
  return (
    <Scrim onClose={onClose}>
      <div role="dialog" aria-label={filter ? "Edit filter" : "New filter"} className="dialog w-[560px] max-w-[calc(100vw-24px)]">
        <header>
          {filter ? "Edit filter" : "New filter"}
          <span className="grow" />
        </header>
        <div className="flex max-h-[70dvh] flex-col gap-3 overflow-y-auto p-3.5">
          {!ready && <p className="text-[13px] text-warn">Saved filters need a database change that isn&apos;t applied yet, so Save won&apos;t keep it.</p>}
          <div className="flex gap-2">
            <input aria-label="Emoji" value={emoji} onChange={(e) => setEmoji(e.target.value.slice(0, 4))} placeholder="🔎" className="h-10 w-14 px-2 text-center text-[18px]" />
            <input autoFocus aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, like Errands or This week at home" className="h-10 min-w-0 flex-1 px-2.5 text-[16px]" />
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[13px] text-muted">
              Lists
              <AreaPicker folders={folders} value={r.areas ?? null} onChange={(areas) => set({ areas })} />
            </label>
            <label className="flex flex-col gap-1 text-[13px] text-muted">
              Date
              <select value={r.date ?? "all"} onChange={(e) => set({ date: e.target.value as DateRule })} className="h-9 px-2 text-[14px] text-ink">
                {DATE_RULES.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[13px] text-muted">
              For
              <select value={r.person ?? "all"} onChange={(e) => set({ person: e.target.value as FilterRules["person"] })} className="h-9 px-2 text-[14px] text-ink">
                {PERSONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[13px] text-muted">
              Words in the title or notes
              <input value={r.words ?? ""} onChange={(e) => set({ words: e.target.value })} placeholder="Any" className="h-9 px-2 text-[14px] text-ink" />
            </label>
          </div>
          <div>
            <div className="text-[13px] text-muted">Priority</div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Chip on={!r.priorities} onClick={() => set({ priorities: null })}>
                All
              </Chip>
              {PRIORITIES.map((p) => (
                <Chip key={p.value} on={!!r.priorities?.includes(p.value)} onClick={() => set({ priorities: toggle<PriorityKey>(r.priorities, p.value) })}>
                  {p.label}
                </Chip>
              ))}
            </div>
          </div>
          {categoriesReady && categories.length > 0 && (
            <div>
              <div className="text-[13px] text-muted">Categories</div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                <Chip on={!r.categories} onClick={() => set({ categories: null })}>
                  Any
                </Chip>
                {categories.map((c) => (
                  <Chip key={c.id} on={!!r.categories?.includes(c.id)} onClick={() => set({ categories: toggle(r.categories, c.id) })}>
                    {c.name}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          <label className="flex items-center gap-2 text-[14px]">
            <input type="checkbox" checked={!!r.done} onChange={(e) => set({ done: e.target.checked })} />
            Also show projects finished in the last 30 days
          </label>
        </div>
        <footer>
          {filter && (
            <button
              type="button"
              onClick={() => {
                if (!confirm(`Delete the filter "${filter.name}"? Its projects stay.`)) return;
                void deleteFilter(filter.id);
                onDeleted?.();
              }}
              className="btn danger"
            >
              Delete filter
            </button>
          )}
          <span className="grow" />
          <button type="button" onClick={onClose} className="btn">
            Cancel
          </button>
          <button type="button" disabled={!ready || !name.trim()} onClick={() => void save()} className="btn primary">
            Save
          </button>
        </footer>
      </div>
    </Scrim>
  );
}

/** The saved filters as menu rows (`row` draws one like the other list rows). */
export function FilterRows({ row }: { row: (href: string, f: SavedFilter) => React.ReactNode }) {
  const { list, ready } = useSavedFilters();
  if (!ready || !list.length) return null;
  return <>{list.map((f) => row(filterHref(f.id), f))}</>;
}

export function FilterLink({ f, className, children }: { f: SavedFilter; className: string; children?: React.ReactNode }) {
  return (
    <Link href={filterHref(f.id)} title={f.name} className={className}>
      {children}
    </Link>
  );
}
