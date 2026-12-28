"use client";

// Categories for projects, like Things' tags (the app says "Categories", since it's called
// Tagged). The Categories card (check categories on or off for one project or several picked
// ones, New Category, Manage), small labels on project rows, and the filter chips at the top
// of the lists. Tables: categories and card_categories (the categories migration).
import Link from "next/link";
import { useRef, useState } from "react";
import { Scrim } from "@/components/scrim";
import { useStore } from "@/lib/store";
import type { CardCategory, Category, Folder } from "@/lib/types";

/** The category names a project has, in the list's order. */
export function categoriesOf(cardId: string, categories: Category[], links: CardCategory[]): Category[] {
  const ids = new Set(links.filter((l) => l.card_id === cardId).map((l) => l.category_id));
  return categories.filter((c) => ids.has(c.id));
}

export function CategoryGlyph({ className = "size-[18px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden>
      <path d="M3.5 4.8v6.1a1.6 1.6 0 0 0 .47 1.13l8.1 8.1a1.6 1.6 0 0 0 2.26 0l6.04-6.04a1.6 1.6 0 0 0 0-2.26l-8.1-8.1A1.6 1.6 0 0 0 11.13 3.3H5a1.5 1.5 0 0 0-1.5 1.5z" />
      <circle cx="8" cy="7.8" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** The Categories card, like Things: tap a category to put it on (✓) or take it off. With
 *  several picked projects, a ✓ means they all have it, and a tap gives it to all of them. */
export function CategoriesSheet({ cardIds, area, onClose }: { cardIds: string[]; area?: Folder; onClose: () => void }) {
  const { categories, cardCategories, actions } = useStore();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const input = useRef<HTMLInputElement>(null);
  // Escape cancels the new name; the blur that follows must not save it.
  const cancelled = useRef(false);

  // For an Area (its ••• → Add Categories), the Area remembers them too, so projects added
  // to it later get them (needs the area_categories column).
  const areaCats = area && "category_ids" in area ? (area.category_ids ?? []) : null;
  const everyCard = (catId: string) => cardIds.length > 0 && cardIds.every((id) => cardCategories.some((l) => l.card_id === id && l.category_id === catId));
  const hasAll = (catId: string) => (areaCats ? areaCats.includes(catId) || everyCard(catId) : everyCard(catId));
  const setAll = (catId: string, on: boolean) => {
    actions.setCardsCategory(cardIds, catId, on);
    if (area && areaCats) actions.setFolderCategories(area.id, on ? [...new Set([...areaCats, catId])] : areaCats.filter((c) => c !== catId));
  };
  const addNew = () => {
    const n = cancelled.current ? "" : name.trim();
    cancelled.current = false;
    if (n) {
      const existing = categories.find((c) => c.name.toLowerCase() === n.toLowerCase());
      const id = existing?.id ?? actions.createCategory(n);
      setAll(id, true);
    }
    setName("");
    setAdding(false);
  };
  const row = "flex min-h-[46px] w-full items-center gap-3 rounded-lg px-2 text-left text-[17px] font-medium active:bg-well";

  return (
    <Scrim onClose={onClose} className="px-4">
      <div
        role="dialog"
        aria-label="Categories"
        className="dialog max-h-[80dvh] w-full max-w-[380px] p-4"
      >
        <div className="relative flex h-10 shrink-0 items-center justify-center">
          <h2 className="text-[17px] font-semibold">Categories</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="absolute right-0 flex size-9 items-center justify-center rounded-pill bg-well text-[18px] text-muted">
            ✕
          </button>
        </div>
        <div className="mt-2 min-h-[120px] flex-1 overflow-y-auto">
          {categories.map((c) => {
            const on = hasAll(c.id);
            return (
              <button key={c.id} type="button" aria-pressed={on} className={row} onClick={() => setAll(c.id, !on)}>
                <CategoryGlyph className={`size-[20px] ${on ? "text-accent" : "text-muted"}`} />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                {on && (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </button>
            );
          })}
          {adding && (
            <div className="flex min-h-[46px] items-center gap-3 rounded-lg bg-accent-soft px-2">
              <CategoryGlyph className="size-[20px] text-muted" />
              <input
                ref={input}
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={addNew}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    // Only cancel the new name, don't close the whole card.
                    e.stopPropagation();
                    cancelled.current = true;
                    e.currentTarget.blur();
                  }
                }}
                maxLength={40}
                placeholder="New Category"
                aria-label="New category name"
                enterKeyHint="done"
                className="min-w-0 flex-1 bg-transparent text-[17px] font-medium outline-none placeholder:text-muted"
              />
            </div>
          )}
          {!categories.length && !adding && <p className="px-2 py-4 text-center text-[15px] text-muted">No categories yet. Make one with New Category.</p>}
        </div>
        <div className="mt-3 grid shrink-0 grid-cols-2 gap-2.5">
          <Link href="/settings?s=projects#categories" onClick={onClose} className="flex h-11 items-center justify-center rounded-pill bg-well text-[16px] font-semibold">
            Manage
          </Link>
          <button type="button" onClick={() => setAdding(true)} className="h-11 rounded-pill bg-well text-[16px] font-semibold">
            New Category
          </button>
        </div>
      </div>
    </Scrim>
  );
}

/** A project's categories as small gray labels on its row (up to two, then "+N"). */
export function CategoryLabels({ cardId, max = 2 }: { cardId: string; max?: number }) {
  const { categories, cardCategories } = useStore();
  const list = categoriesOf(cardId, categories, cardCategories);
  if (!list.length) return null;
  return (
    <span className="flex shrink-0 items-center gap-1">
      {list.slice(0, max).map((c) => (
        <span key={c.id} className="max-w-[90px] truncate rounded-pill bg-well px-2 py-0.5 text-[12px] font-semibold text-muted normal-case">
          {c.name}
        </span>
      ))}
      {list.length > max && <span className="text-[12px] font-semibold text-muted">+{list.length - max}</span>}
    </span>
  );
}

/** The chips at the top of a list, like Things: All, then each category the shown projects
 *  use. Only shows when at least one of them has a category. */
export function CategoryFilter({ cardIds, value, onChange }: { cardIds: string[]; value: string | null; onChange: (id: string | null) => void }) {
  const { categories, cardCategories } = useStore();
  const shown = new Set(cardIds);
  const used = categories.filter((c) => c.id === value || cardCategories.some((l) => l.category_id === c.id && shown.has(l.card_id)));
  if (!used.length) return null;
  const chip = (on: boolean) => `h-8 shrink-0 rounded-md px-3.5 text-[14px] font-semibold ${on ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-well text-ink"}`;
  return (
    <div className="no-scrollbar -mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1" data-no-swipe>
      <button type="button" aria-pressed={!value} onClick={() => onChange(null)} className={chip(!value)}>
        All
      </button>
      {used.map((c) => (
        <button key={c.id} type="button" aria-pressed={value === c.id} onClick={() => onChange(value === c.id ? null : c.id)} className={chip(value === c.id)}>
          {c.name}
        </button>
      ))}
    </div>
  );
}
