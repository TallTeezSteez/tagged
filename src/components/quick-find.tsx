"use client";

// Quick Find (like Things), on every page of the app: a card at the top with the search box.
// Open it from Home's Quick Find pill, or pull any page down from its very top (like pull to
// refresh). Mounted once in the app shell.
import { haptic } from "@/lib/haptic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AreaIcon } from "@/components/area-icon";
import { SearchIcon } from "@/components/icons";
import { ListIcon, Pie } from "@/components/ios";
import { readRecent, type Recent } from "@/lib/recent";
import { useStore } from "@/lib/store";
import { useMeals } from "@/lib/meals";
import { useMode } from "@/lib/mode";
import { ModeIcon } from "@/components/mode-switch";
import type { Card, Folder } from "@/lib/types";

type QfList = "inbox" | "today" | "upcoming" | "anytime" | "someday" | "logbook" | "matrix";
const hrefFor = (l: QfList) => `/projects?l=${l}`;
const areaHref = (id: string) => `/projects?l=area&f=${id}`;
const noSubscribe = () => () => {};

/** Quick Find, like Things: a card at the top with the search box and ✕; empty, it lists
 *  Recent (lists, Areas and projects opened lately, on this device); typing finds lists, Areas,
 *  projects (title, notes, steps, categories), Area to-dos and recipes (title, categories). Always in the page but hidden, so
 *  a tap or pull can focus its box right away (which brings up the keyboard on an iPhone). */
export function QuickFind() {
  const inputRef = useRef<HTMLInputElement>(null);
  usePullToSearch(inputRef);
  // Drawn on the page body, so only once the page is in the browser (not while prerendering).
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  const router = useRouter();
  const { cards, folders, items, todos, categories, cardCategories } = useStore();
  const meals = useMeals();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [recent, setRecent] = useState<Recent[]>([]);
  const close = () => {
    setOpen(false);
    setText("");
    inputRef.current?.blur();
  };
  const mode = useMode();
  const go = (href: string) => {
    close();
    router.push(href);
  };
  const LISTS: { key: QfList; name: string }[] = [
    { key: "inbox", name: "Inbox" },
    { key: "today", name: "Today" },
    { key: "upcoming", name: "Upcoming" },
    { key: "anytime", name: "Anytime" },
    { key: "someday", name: "Someday" },
    { key: "logbook", name: "Logbook" },
    { key: "matrix", name: "Matrix" },
  ];
  const live = cards.filter((c) => !c.archived_at && c.status !== "done");
  type Hit = { key: string; label: string; sub?: string; icon: React.ReactNode; href: string; run?: () => void };
  // In Work mode the lists (Matrix included) open Work's own.
  const listHit = (l: { key: QfList; name: string }): Hit => ({ key: `l${l.key}`, label: l.name, icon: <ListIcon list={l.key} size={22} />, href: mode.mode === "work" ? `/work?l=${l.key}` : hrefFor(l.key) });
  const areaHit = (f: Folder): Hit => ({
    key: `a${f.id}`,
    label: f.name,
    icon: f.emoji ? (
      <AreaIcon folder={f} size={20} />
    ) : (
      <svg viewBox="0 0 24 24" className="size-[22px] text-green" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
        <path d="M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" />
        <path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" />
      </svg>
    ),
    href: areaHref(f.id),
  });
  const cardHit = (c: Card): Hit => ({
    key: `p${c.id}`,
    label: c.title,
    sub: folders.find((f) => f.id === c.folder_id)?.name,
    icon: <Pie fraction={0} size={20} />,
    href: `/projects/${c.id}`,
  });
  const q = text.trim().toLowerCase();
  let hits: Hit[];
  if (!q) {
    hits = recent
      .map((r) =>
        r.kind === "list"
          ? LISTS.find((l) => l.key === r.id) && listHit(LISTS.find((l) => l.key === r.id)!)
          : r.kind === "area"
            ? folders.find((f) => f.id === r.id) && areaHit(folders.find((f) => f.id === r.id)!)
            : cards.find((c) => c.id === r.id) && cardHit(cards.find((c) => c.id === r.id)!),
      )
      .filter((h): h is Hit => !!h);
  } else {
    const has = (s: string | null | undefined) => !!s && s.toLowerCase().includes(q);
    // "work" or "personal" offers the mode switch (the owner only, 2026-10-24).
    const otherMode = mode.mode === "work" ? "personal" : "work";
    const otherName = otherMode === "work" ? "Work" : "Personal";
    const modeHit: Hit[] =
      mode.canSwitch && q.length >= 2 && (otherName.toLowerCase().startsWith(q) || `switch to ${otherName}`.toLowerCase().startsWith(q) || q.startsWith("mode"))
        ? [{ key: "mode", label: `Switch to ${otherName}`, icon: <span className="text-accent"><ModeIcon mode={otherMode} className="size-[20px]" /></span>, href: "", run: () => mode.setMode(otherMode) }]
        : [];
    hits = [
      ...modeHit,
      ...LISTS.filter((l) => has(l.name)).map(listHit),
      ...folders.filter((f) => has(f.name)).map(areaHit),
      ...live
        .filter(
          (c) =>
            has(c.title) ||
            has(c.notes) ||
            items.some((i) => i.card_id === c.id && has(i.title)) ||
            cardCategories.some((l) => l.card_id === c.id && has(categories.find((k) => k.id === l.category_id)?.name)),
        )
        .map(cardHit),
      ...todos
        .filter((t) => !t.done && (has(t.title) || has(t.notes)))
        .map((t) => ({
          key: `t${t.id}`,
          label: t.title,
          sub: folders.find((f) => f.id === t.folder_id)?.name,
          icon: <span className="block size-[18px] rounded-xs border-2 border-overlay" />,
          href: areaHref(t.folder_id),
        })),
      // Recipes (Meals), from the small index the Meals store keeps on every page.
      ...(meals.ready ? meals.index : [])
        .filter((r) => has(r.title) || r.categories.some(has))
        .map((r) => ({ key: `r${r.id}`, label: r.title, sub: "Recipe", icon: <ListIcon list="meals" size={22} />, href: `/meals/recipes/${r.id}` })),
    ].slice(0, 30);
  }
  if (!mounted) return null;
  return createPortal(
    <div className={`fixed inset-0 z-50 transition-opacity ${open ? "opacity-100" : "pointer-events-none opacity-0"}`} aria-hidden={!open}>
      <div className="absolute inset-0 bg-scrim" onClick={close} />
      <div className="absolute inset-x-3 top-[calc(env(safe-area-inset-top)+0.75rem)] mx-auto max-w-[520px] rounded-2xl bg-surface p-4 shadow-window">
        <div className="flex items-center gap-2.5">
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-pill bg-well px-4">
            <SearchIcon className="size-[17px] shrink-0 text-muted" />
            <input
              ref={inputRef}
              id="quick-find-input"
              // Hidden while closed: out of the Tab order, but a tap or pull can still focus it.
              tabIndex={open ? undefined : -1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onFocus={() => {
                setRecent(readRecent());
                setOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") close();
                if (e.key === "Enter" && hits[0]) go(hits[0].href);
              }}
              placeholder="Quick Find"
              aria-label="Quick Find"
              enterKeyHint="go"
              className="min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-muted"
            />
          </label>
          <button type="button" aria-label="Close Quick Find" tabIndex={open ? undefined : -1} onClick={close} className="flex size-11 shrink-0 items-center justify-center rounded-pill bg-well text-[18px] text-muted">
            ✕
          </button>
        </div>
        {!q && hits.length > 0 && <p className="mx-1 mt-4 border-b border-line-soft pb-1.5 text-[15px] font-semibold text-muted">Recent</p>}
        <div className="mt-1 max-h-[45dvh] overflow-y-auto">
          {hits.map((h) => (
            <button key={h.key} type="button" tabIndex={open ? undefined : -1} onClick={() => (h.run ? (close(), h.run()) : go(h.href))} className="flex min-h-[46px] w-full items-center gap-3 rounded-lg px-1.5 text-left active:bg-well">
              <span className="flex w-7 shrink-0 justify-center">{h.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[17px] font-medium">{h.label}</span>
                {h.sub && <span className="block truncate text-[13px] text-muted">{h.sub}</span>}
              </span>
            </button>
          ))}
          {q && !hits.length && <p className="px-2 py-6 text-center text-[15px] text-muted">Nothing matches “{text.trim()}”.</p>}
          {!q && !hits.length && <p className="px-2 py-6 text-center text-[15px] text-muted">Quickly switch lists, find projects and to-dos, or search categories.</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Pull any page down from its very top (like pull to refresh) to open Quick Find. Not from a
 *  sheet, a card window or a menu over the page, not while dragging, and not when the touch is
 *  inside something that has scrolled (a board column, a long list in a window). */
function usePullToSearch(input: React.RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    let startY: number | null = null;
    let pulled = false;
    const scrolledAbove = (el: Element | null) => {
      for (let e = el; e && e !== document.body; e = e.parentElement) if (e.scrollTop > 0) return true;
      return false;
    };
    const onStart = (e: TouchEvent) => {
      const target = e.target as Element | null;
      const blocked =
        !!target?.closest('[role="dialog"], [role="menu"], [aria-modal="true"], .fixed, [data-no-pull]') || scrolledAbove(target);
      startY = window.scrollY <= 0 && !blocked ? e.touches[0].clientY : null;
      pulled = false;
    };
    const onMove = (e: TouchEvent) => {
      if (document.documentElement.classList.contains("card-dragging")) {
        startY = null;
        return;
      }
      if (!pulled && startY !== null && e.touches[0].clientY - startY > 90) {
        pulled = true;
        // A light tap when the pull is far enough to open Quick Find.
        haptic();
      }
    };
    const onEnd = () => {
      if (pulled) input.current?.focus();
      startY = null;
      pulled = false;
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
    };
  }, [input]);
}
