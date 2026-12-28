"use client";

import { useEffect, useRef } from "react";
import { haptic } from "@/lib/haptic";

/**
 * A sideways swipe on one element (the Inbox cards): it follows the finger on the screen,
 * once per frame and transform only, then springs back; onRelease gets how far it went.
 * Up-and-down still scrolls the page. Put it on an element with touch-pan-y. A light haptic
 * tap marks the moment the swipe passes `trigger` px (where letting go will act).
 */
export function useSwipeX<T extends HTMLElement>(onRelease: (dx: number) => void, trigger = 110) {
  const ref = useRef<T>(null);
  const release = useRef(onRelease);
  useEffect(() => {
    release.current = onRelease;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let x0 = 0;
    let y0 = 0;
    let dx = 0;
    let on = false;
    let locked = false;
    let armed = false;
    let frame = 0;
    const paint = () => {
      frame = 0;
      el.style.transform = dx ? `translate3d(${dx}px,0,0)` : "";
      const now = Math.abs(dx) >= trigger;
      if (now && !armed) haptic();
      armed = now;
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
      dx = 0;
      on = true;
      locked = false;
      armed = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!on) return;
      const x = e.touches[0].clientX - x0;
      const y = e.touches[0].clientY - y0;
      if (!locked) {
        // Wait for a clear direction before deciding: mostly up and down is a scroll.
        if (Math.abs(x) < 10 && Math.abs(y) < 10) return;
        if (Math.abs(y) >= Math.abs(x)) {
          on = false;
          return;
        }
        locked = true;
        x0 += Math.sign(x) * 10;
        el.style.transition = "none";
        el.style.willChange = "transform";
      }
      dx = e.touches[0].clientX - x0;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const settle = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.style.transition = calm ? "none" : "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)";
      el.style.transform = "";
      setTimeout(() => {
        el.style.transition = "";
        el.style.willChange = "";
      }, 320);
    };
    const onEnd = () => {
      if (!on) return;
      on = false;
      if (!locked) return;
      const went = dx;
      dx = 0;
      settle();
      release.current(went);
    };
    const onCancel = () => {
      if (!on) return;
      on = false;
      dx = 0;
      if (locked) settle();
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: true });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onCancel);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onCancel);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [trigger]);
  return ref;
}
