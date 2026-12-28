"use client";

// One list of items (projects or Work cards) and Areas, like Things. Items with no Area can sit
// anywhere in it: at the top, or right after any Area (`home_after`). Each Area's header is
// followed by its own items. Press and drag any row:
// - drop it between rows to put it there (a spot between an Area's items puts it in that Area;
//   a spot under an Area's last item, or under a folded or empty Area, keeps it out of any Area);
// - hold it over an Area's name to put it in that Area (the name lights up);
// - drag an Area header to move the Area (only the headers show while one is dragged; the items
//   that sit after it go with it).
// Shared by the phone Home and the computer menu (Personal and Work); the caller draws the rows
// and saves the moves.
import { Fragment, useEffect, useRef, useState } from "react";
import { useCardDrag } from "@/lib/use-card-drag";

// An Area drag's spots are counted from here, apart from the full list's row numbers.
const AREA_SPOT = 100000;

/** Where an item sits: in an Area, or out of any Area right after one (null: at the top). */
export type TreeSpot = { area: string | null; after: string | null };

type Row = { key: string; kind: "item"; id: string; spot: TreeSpot } | { key: string; kind: "area"; id: string };

export function AreaTree({
  areaIds,
  itemsIn,
  looseAfter,
  folded,
  onMoveArea,
  onPlace,
  renderArea,
  renderItem,
  divider,
  slotClass,
  hide = "",
  column,
  extra,
}: {
  /** The Areas in their saved order. */
  areaIds: string[];
  /** An Area's own item ids, in their saved order. */
  itemsIn: (areaId: string) => string[];
  /** The ids of items with no Area that sit right after an Area (null: at the top), in order. */
  looseAfter: (after: string | null) => string[];
  /** Areas folded shut: just the header shows. */
  folded: string[];
  /** Saves an Area's new place, just above another Area (null: at the end). */
  onMoveArea: (id: string, beforeId: string | null) => void;
  /** Saves an item's new place: above `beforeId` (null: at the end) among `groupIds`, at `spot`. */
  onPlace: (id: string, beforeId: string | null, groupIds: string[], spot: TreeSpot) => void;
  /** An Area's header; `over` is true while an item is held over it (dropping puts it in). */
  renderArea: (id: string, index: number, over: boolean) => React.ReactNode;
  renderItem: (id: string, spot: TreeSpot) => React.ReactNode;
  /** Drawn above each Area header that has something above it. */
  divider: React.ReactNode;
  /** Classes for the spot a row will land in (its height comes from the dragged row). */
  slotClass: string;
  /** Class that hides item rows (when the menu is folded to icons). */
  hide?: string;
  /** The drag list's name (any word; one per tree on the page). */
  column: string;
  /** Something to draw after a row (by its key: `p:<id>` or `a:<id>`), or at the top (null). */
  extra?: (key: string | null) => React.ReactNode;
}) {
  const rows: Row[] = [
    ...looseAfter(null).map((id) => ({ key: `p:${id}`, kind: "item" as const, id, spot: { area: null, after: null } })),
    ...areaIds.flatMap((a) => [
      { key: `a:${a}`, kind: "area" as const, id: a },
      ...(folded.includes(a) ? [] : itemsIn(a).map((id) => ({ key: `p:${id}`, kind: "item" as const, id, spot: { area: a, after: null } }))),
      ...looseAfter(a).map((id) => ({ key: `p:${id}`, kind: "item" as const, id, spot: { area: null, after: a } })),
    ]),
  ];
  const groupOf = (spot: TreeSpot) => (spot.area ? itemsIn(spot.area) : looseAfter(spot.after));

  // The Area whose name an item is held over (dropping puts the item in it).
  const [over, setOver] = useState<string | null>(null);
  const overRef = useRef<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const { ref, target: drag } = useCardDrag<string>({
    // An Area drag shows just the headers, so its spots are kept in their own range. The first
    // move comes before the headers-only list is drawn, so its index still counts every row:
    // turn it into a count of the headers above, or a quick release would send the Area to the top.
    place: (id: string, _list: string, index: number): number =>
      !id.startsWith("a:")
        ? index
        : AREA_SPOT + (draggingArea ? index : rows.filter((r) => r.key !== id).slice(0, index).filter((r) => r.kind === "area").length),
    onDrop(to) {
      const moved = rows.find((r) => r.key === to.id);
      const into = overRef.current;
      overRef.current = null;
      setOver(null);
      if (!moved) return;
      const others = shown.filter((r) => r.key !== to.id);
      if (moved.kind === "area") {
        const before = others.slice(Math.max(0, to.index - AREA_SPOT)).find((r) => r.kind === "area");
        onMoveArea(moved.id, before?.id ?? null);
        return;
      }
      // Held over an Area's name: into that Area, at its end.
      if (into) {
        const spot = { area: into, after: null };
        onPlace(moved.id, null, groupOf(spot), spot);
        return;
      }
      const next = others[to.index];
      const prev = others[to.index - 1];
      let spot: TreeSpot;
      let before: string | null = null;
      if (next?.kind === "item") {
        spot = next.spot;
        before = next.id;
      } else if (!prev) spot = { area: null, after: null };
      else if (prev.kind === "area") spot = { area: null, after: prev.id };
      else spot = prev.spot.area ? { area: null, after: prev.spot.area } : prev.spot;
      onPlace(moved.id, before, groupOf(spot), spot);
    },
  });
  const draggingArea: boolean = drag?.id.startsWith("a:") ?? false;
  const draggingItem = !!drag && !draggingArea;

  // While an item is dragged, watch for it being held over an Area's name.
  useEffect(() => {
    if (!draggingItem) return;
    const check = (x: number, y: number) => {
      let hit: string | null = null;
      for (const el of box.current?.querySelectorAll<HTMLElement>('[data-card-id^="a:"]') ?? []) {
        const r = el.getBoundingClientRect();
        // The middle of the name, so the spots just above and below it still mean "between".
        if (r.height && x >= r.left && x <= r.right && y >= r.top + r.height * 0.25 && y <= r.bottom - r.height * 0.25) {
          hit = el.dataset.cardId!.slice(2);
          break;
        }
      }
      if (hit !== overRef.current) {
        overRef.current = hit;
        setOver(hit);
      }
    };
    // Once per frame, not on every move event (each check measures every Area's name).
    let frame = 0;
    let px = 0;
    let py = 0;
    const schedule = (x: number, y: number) => {
      px = x;
      py = y;
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          check(px, py);
        });
    };
    const onPointer = (e: PointerEvent) => schedule(e.clientX, e.clientY);
    const onTouch = (e: TouchEvent) => e.touches[0] && schedule(e.touches[0].clientX, e.touches[0].clientY);
    window.addEventListener("pointermove", onPointer);
    window.addEventListener("touchmove", onTouch, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("touchmove", onTouch);
      overRef.current = null;
      setOver(null);
    };
  }, [draggingItem]);

  const shown = draggingArea ? rows.filter((r) => r.kind === "area") : rows;
  const others = drag ? shown.filter((r) => r.key !== drag.id) : shown;
  const slotIndex = !drag
    ? -1
    : draggingArea
      ? drag.index >= AREA_SPOT
        ? drag.index - AREA_SPOT
        : areaIds.findIndex((a) => `a:${a}` === drag.id)
      : drag.index;
  const slotBefore = drag ? others[slotIndex]?.key : undefined;
  // While the item is held over an Area's name the name lights up instead; the spot keeps its
  // room (just unseen) so the rows don't jump out from under the finger.
  const slot = drag && <div style={{ height: drag.height }} className={`drop-slot ${slotClass} ${over ? "invisible" : ""}`} />;
  const topLoose = looseAfter(null).length;
  // The first item (still shown) of each run of no-Area items after an Area.
  const firstLoose = new Set(
    areaIds.map((a) => looseAfter(a).find((id) => `p:${id}` !== drag?.id)).filter((id): id is string => !!id).map((id) => `p:${id}`),
  );

  return (
    <div ref={box}>
      <div ref={ref}>
        <div data-column={column} className="flex flex-col">
          {!drag && extra?.(null)}
          {shown.map((r) => {
            const hidden = r.key === drag?.id;
            const i = r.kind === "area" ? areaIds.indexOf(r.id) : 0;
            return (
              <Fragment key={r.key}>
                {r.kind === "area" && !hidden && (i > 0 || topLoose > 0) && divider}
                {/* Projects with no Area that sit after an Area get their own divider, so they
                    read as their own group, not as the Area's last projects. */}
                {r.kind === "item" && !draggingArea && r.spot.area === null && r.spot.after !== null && firstLoose.has(r.key) && divider}
                {r.key === slotBefore && slot}
                <div data-card-id={r.key} className={`relative select-none [-webkit-touch-callout:none] ${hidden ? "hidden" : ""} ${r.kind === "item" ? hide : ""}`}>
                  {r.kind === "area" ? renderArea(r.id, i, over === r.id) : renderItem(r.id, r.spot)}
                </div>
                {!drag && extra?.(r.key)}
              </Fragment>
            );
          })}
          {drag && slotIndex >= others.length && slot}
        </div>
      </div>
    </div>
  );
}

/** The parts of a project's (or Work card's) row that a new spot changes, or null when none do. */
export function spotPatch(spot: TreeSpot, was: { area: string | null; after: string | null }, homeOrder: boolean) {
  const after = spot.area ? null : spot.after;
  const patch: { area?: string | null; after?: string | null } = {};
  if (spot.area !== was.area) patch.area = spot.area;
  // Without the home_after column, items with no Area always sit at the top.
  if (homeOrder && after !== was.after) patch.after = after;
  return patch;
}
