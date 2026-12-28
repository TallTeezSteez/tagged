"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Status } from "@/lib/types";

// Drag and drop for board cards, for both mouse and touch.
// Mouse: press and move. Touch: press and hold for a moment, then move
// (a quick swipe still scrolls the page). While dragging, a copy of the card
// follows your finger and a slot (drop-slot) shows exactly where it will land.
//
// The board marks columns with data-column="<status>" and cards with data-card-id.
// The sidebar uses it too, to reorder Areas (one "column" of Area links).

export type DragTarget<S extends string = Status> = {
  id: string;
  status: S;
  /** Where the card will land, counting the other cards in that column. */
  index: number;
  /** Height of the dragged card, for the slot. */
  height: number;
};

const HOLD_MS = 350;
const MOUSE_SLOP = 5;
const TOUCH_SLOP = 10;
const SLIDE_MS = 180;
const SETTLE_MS = 150;

/** Where a card sits in the layout, ignoring any slide animation still moving it. Measuring
 * the moving (animated) position made the slot flip back and forth on phones, where the finger
 * stays still while the cards slide under it, so the cards twitched. */
function layoutRect(e: HTMLElement) {
  const r = e.getBoundingClientRect();
  const t = getComputedStyle(e).transform;
  if (!t || t === "none") return r;
  const m = new DOMMatrixReadOnly(t);
  return new DOMRect(r.left - m.m41, r.top - m.m42, r.width, r.height);
}

const motionOk = () =>
  typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useCardDrag<S extends string = Status>({
  place,
  onDrop,
}: {
  /** Limit where a card may go (it stays within its priority group). */
  place: (id: string, status: S, index: number) => number;
  onDrop: (target: DragTarget<S>, from: DragTarget<S>) => void;
}) {
  // A callback ref (kept in state), so the listeners attach whenever the element
  // appears, even if it shows up after the first render (e.g. once loading ends).
  const [root, ref] = useState<HTMLDivElement | null>(null);
  const [target, setTarget] = useState<DragTarget<S> | null>(null);
  const callbacks = useRef({ place, onDrop });
  useEffect(() => {
    callbacks.current = { place, onDrop };
  });

  // Cards slide to their new spot (instead of jumping) when the slot moves.
  // Before each change we remember where every card is; after React draws the change
  // we animate each moved card from its old spot (transform only, so heights never animate).
  const before = useRef<Map<string, DOMRect> | null>(null);
  // Touch drags skip the slide: on a phone the finger sits still while the page scrolls under
  // it, and sliding cards there looked like twitching. The slot just jumps, as before.
  const slides = useRef(true);
  // How the dropped card comes in (computer): moved up in its column it slides up from below,
  // moved down it drops in from above; moved to a column on the left it comes in from the
  // right, and to a column on the right from the left.
  const dropFrom = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const snapshot = useCallback(() => {
    if (!root || !motionOk() || !slides.current) return;
    const map = new Map<string, DOMRect>();
    root.querySelectorAll<HTMLElement>("[data-card-id]").forEach((e) => {
      map.set(e.dataset.cardId!, e.getBoundingClientRect());
    });
    before.current = map;
  }, [root]);
  useLayoutEffect(() => {
    const prev = before.current;
    before.current = null;
    if (!prev || !root) return;
    root.querySelectorAll<HTMLElement>("[data-card-id]").forEach((e) => {
      const id = e.dataset.cardId!;
      const drop = dropFrom.current?.id === id ? dropFrom.current : null;
      const old = prev.get(id);
      // A card that was hidden (the one being dragged) has no real old spot: without this it
      // slid in from the top-left corner of the screen.
      if (!drop && (!old || (old.width === 0 && old.height === 0))) return;
      // Start from where the card is drawn right now (mid-slide included), and stop any
      // slide still running so two never fight over the same card.
      e.getAnimations().forEach((a) => a.cancel());
      const now = e.getBoundingClientRect();
      const dx = drop ? drop.dx : old!.left - now.left;
      const dy = drop ? drop.dy : old!.top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      e.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
        { duration: SLIDE_MS, easing: "ease-out" },
      );
    });
    dropFrom.current = null;
  }, [target, root]);

  useEffect(() => {
    if (!root) return;

    let pending: {
      el: HTMLElement;
      x: number;
      y: number;
      touch: boolean;
      timer?: number;
    } | null = null;
    let drag: {
      id: string;
      ghost: HTMLElement;
      dx: number;
      dy: number;
      x: number;
      y: number;
      from: DragTarget<S>;
      current: DragTarget<S>;
      /** How many cards were above the finger last time (before the priority limit), for the dead zone. */
      raw: number;
      touch: boolean;
      frame: number;
      // The finger moved since the last frame: follow() runs once per frame, not per event.
      dirty?: boolean;
      /** When the phone board may step to the next column again. */
      stepAt: number;
    } | null = null;

    const otherCards = (column: Element, id: string) =>
      [...column.querySelectorAll<HTMLElement>("[data-card-id]")].filter(
        (e) => e.dataset.cardId !== id,
      );

    function begin() {
      if (!pending) return;
      const el = pending.el;
      const column = el.closest<HTMLElement>("[data-column]");
      if (!column) return;
      const id = el.dataset.cardId!;
      const rect = el.getBoundingClientRect();
      const cards = [...column.querySelectorAll<HTMLElement>("[data-card-id]")];
      const from: DragTarget<S> = {
        id,
        status: column.dataset.column as S,
        index: cards.indexOf(el),
        height: rect.height,
      };

      const ghost = el.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-card-id");
      Object.assign(ghost.style, {
        position: "fixed",
        left: "0",
        top: "0",
        width: `${rect.width}px`,
        margin: "0",
        zIndex: "60",
        pointerEvents: "none",
        // Lifted, iOS style: a soft layered shadow and a slight scale, no tilt.
        boxShadow: "var(--shadow-3)",
        transition: "none",
      });
      // A see-through row (like an Area header on the phone Home) gets a card behind it,
      // so it reads as one piece while it floats.
      const bg = getComputedStyle(el).backgroundColor;
      if (bg === "transparent" || bg === "rgba(0, 0, 0, 0)") {
        Object.assign(ghost.style, { background: "var(--surface)", borderRadius: "14px" });
      }
      document.body.appendChild(ghost);

      drag = {
        id,
        ghost,
        dx: pending.x - rect.left,
        dy: pending.y - rect.top,
        x: pending.x,
        y: pending.y,
        from,
        current: from,
        raw: from.index,
        touch: pending.touch,
        frame: requestAnimationFrame(autoScroll),
        stepAt: performance.now() + 400, // not the moment a drag starts
      };
      slides.current = !drag.touch;
      // Hold the board and columns still on a phone while a card is dragged (they still scroll
      // when the card nears an edge, since that scrolling is done in code).
      if (drag.touch) document.documentElement.classList.add("card-dragging");
      pending = null;
      navigator.vibrate?.(10);
      document.documentElement.style.cursor = "grabbing";
      snapshot();
      setTarget(from);
      follow();
    }

    function follow() {
      if (!drag) return;
      const { x, y, id } = drag;
      drag.ghost.style.transform = `translate(${x - drag.dx}px, ${y - drag.dy}px) scale(1.02)`;
      const column = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-column]");
      // Between columns, or over another drag list's column (the Home's projects with no Area
      // sit right above the Areas): keep the last spot.
      if (!column || !root!.contains(column)) return;
      const status = column.dataset.column as S;
      // A small dead zone around each card's middle, so a finger resting near the line
      // doesn't flip the slot back and forth.
      const mids = otherCards(column, id).map((e) => {
        const r = layoutRect(e);
        return r.top + r.height / 2;
      });
      const zone = drag.touch ? 16 : 6;
      const strict = mids.filter((m) => m < y - zone).length;
      const loose = mids.filter((m) => m < y + zone).length;
      const above =
        status === drag.current.status && drag.raw >= strict && drag.raw <= loose ? drag.raw : mids.filter((m) => m < y).length;
      drag.raw = above;
      const index = callbacks.current.place(id, status, above);
      if (index !== drag.current.index || status !== drag.current.status) {
        drag.current = { ...drag.current, status, index };
        snapshot();
        setTarget(drag.current);
      }
    }

    // How fast to scroll when the pointer is within 60px of an edge (0 when it isn't).
    const edgeSpeed = (pos: number, start: number, end: number) =>
      pos < start + 60 ? -Math.min(16, (start + 60 - pos) / 4) :
      pos > end - 60 ? Math.min(16, (pos - (end - 60)) / 4) : 0;

    // Scroll when a card is dragged near an edge: the page near the top or bottom,
    // the board near its left or right side, and a column near its own top or bottom.
    function autoScroll() {
      if (!drag) return;
      const { x, y } = drag;
      let moved = false;
      const bottomEdge = window.innerHeight - (window.innerWidth < 768 ? 190 : 60);
      const speed =
        y < 100 ? -Math.min(16, (100 - y) / 4) :
        y > bottomEdge ? Math.min(16, (y - bottomEdge) / 4) : 0;
      if (speed) {
        // The page scrolls inside the floating panel when Window transparency is on (.shell-content
        // is then its own scroller, globals.css); otherwise the window scrolls.
        const shell = document.querySelector<HTMLElement>(".shell-content");
        if (shell && shell.scrollHeight > shell.clientHeight && getComputedStyle(shell).overflowY === "auto") shell.scrollBy(0, speed);
        else window.scrollBy(0, speed);
        moved = true;
      }
      const board = [...root!.querySelectorAll<HTMLElement>("[data-board-scroll]")].find(
        (e) => e.offsetParent,
      );
      if (board) {
        const r = board.getBoundingClientRect();
        const dx = edgeSpeed(x, r.left, r.right);
        if (getComputedStyle(board).scrollSnapType.startsWith("x")) {
          // The phone board snaps one column at a time: with the finger right at
          // the screen's edge, step a whole column, then pause before the next.
          const step = x < r.left + 28 ? -1 : x > r.right - 28 ? 1 : 0;
          if (step && performance.now() > drag.stepAt) {
            const w = board.clientWidth;
            board.scrollTo({ left: (Math.round(board.scrollLeft / w) + step) * w, behavior: "smooth" });
            drag.stepAt = performance.now() + 700;
          }
          // Keep finding the column under the finger while a step slides into place.
          if (performance.now() < drag.stepAt) moved = true;
        } else if (dx && y >= r.top && y <= r.bottom) {
          board.scrollLeft += dx;
          moved = true;
        }
      }
      const list = document
        .elementFromPoint(x, y)
        ?.closest("[data-column]")
        ?.querySelector<HTMLElement>("[data-column-scroll]");
      if (list) {
        const r = list.getBoundingClientRect();
        const dy = edgeSpeed(y, r.top, r.bottom);
        if (dy) {
          list.scrollTop += dy;
          moved = true;
        }
      }
      if (moved || drag.dirty) {
        drag.dirty = false;
        follow();
      }
      drag.frame = requestAnimationFrame(autoScroll);
    }

    function end(drop: boolean) {
      if (pending?.timer) clearTimeout(pending.timer);
      pending = null;
      if (!drag) return;
      // Catch the last move before it was drawn, so the drop lands where the finger let go.
      if (drop && drag.dirty) follow();
      const { ghost, frame, from, current } = drag;
      drag = null;
      cancelAnimationFrame(frame);
      ghost.remove();
      document.documentElement.style.cursor = "";
      document.documentElement.classList.remove("card-dragging");
      snapshot();
      if (drop && before.current && (current.status !== from.status || current.index !== from.index)) {
        if (current.status === from.status) {
          // Same column: straight up or down, from the side it came from (at least 48px).
          const up = current.index < from.index;
          dropFrom.current = { id: from.id, dx: 0, dy: up ? 48 : -48 };
        } else {
          // Another column: in from the side the card came from.
          const col = (s: S) => root!.querySelector<HTMLElement>(`[data-column="${CSS.escape(String(s))}"]`)?.getBoundingClientRect();
          const a = col(from.status);
          const b = col(current.status);
          const fromRight = a && b ? a.left > b.left : false;
          dropFrom.current = { id: from.id, dx: fromRight ? 72 : -72, dy: 0 };
        }
      }
      const wasTouch = !slides.current;
      slides.current = true;
      setTarget(null);
      // The release would otherwise count as a tap and open the card.
      const swallow = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 400);
      if (drop && (current.status !== from.status || current.index !== from.index)) {
        callbacks.current.onDrop(current, from);
        // On a phone (no glide), a short settle on the dropped card once it's in its new place.
        if (motionOk() && wasTouch) {
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              root!
                .querySelector<HTMLElement>(`[data-card-id="${CSS.escape(from.id)}"]`)
                ?.animate(
                  [{ transform: "scale(1.03)" }, { transform: "scale(1)" }],
                  { duration: SETTLE_MS, easing: "ease-out" },
                );
            }),
          );
        }
      }
    }

    function start(target: EventTarget | null, x: number, y: number, touch: boolean) {
      const el = (target as Element | null)?.closest<HTMLElement>("[data-card-id]");
      if (!el || !root!.contains(el) || drag) return;
      if ((target as Element).closest("input, textarea, [data-no-drag]")) return;
      pending = { el, x, y, touch };
      if (touch) pending.timer = window.setTimeout(begin, HOLD_MS);
    }

    function moveTo(x: number, y: number) {
      if (drag) {
        drag.x = x;
        drag.y = y;
        drag.dirty = true;
      } else if (pending) {
        const moved = Math.hypot(x - pending.x, y - pending.y);
        if (pending.touch && moved > TOUCH_SLOP) end(false); // it's a scroll
        else if (!pending.touch && moved > MOUSE_SLOP) begin();
      }
    }

    // Mouse
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button === 0) start(e.target, e.clientX, e.clientY, false);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse") moveTo(e.clientX, e.clientY);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === "mouse") end(true);
    };

    // Touch
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return end(false);
      const t = e.touches[0];
      start(e.target, t.clientX, t.clientY, true);
    };
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (drag) e.preventDefault(); // hold the page still while dragging
      moveTo(t.clientX, t.clientY);
    };
    const onTouchEnd = () => end(true);
    const onTouchCancel = () => end(false);

    // Stop the browser's own link drag, and the long-press menu on cards.
    const onDragStart = (e: DragEvent) => {
      if ((e.target as Element).closest?.("[data-card-id]")) e.preventDefault();
    };
    const onContextMenu = (e: Event) => {
      if (pending?.touch || drag) e.preventDefault();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") end(false);
    };

    root.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    root.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd);
    document.addEventListener("touchcancel", onTouchCancel);
    root.addEventListener("dragstart", onDragStart);
    root.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("keydown", onKey);
    return () => {
      end(false);
      root.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      root.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("touchcancel", onTouchCancel);
      root.removeEventListener("dragstart", onDragStart);
      root.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("keydown", onKey);
    };
  }, [root, snapshot]);

  return { ref, target };
}
