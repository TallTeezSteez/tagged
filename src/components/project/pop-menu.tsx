"use client";

// A small drop-down for the project page's chips (status, person, priority) and its ⋯ menu
//. Placed with `fixed` from the button, so scrolling parents can't
// clip it; Escape or a tap outside closes it.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type PopItem = {
  label: string;
  onClick: () => void;
  checked?: boolean;
  danger?: boolean;
  icon?: React.ReactNode;
  /** A hairline above this item, starting a new group (like Things' project menu). */
  divider?: boolean;
  /** A quiet gray value on the right, like "Doing" next to Status. */
  hint?: string;
};

export function PopMenu({
  label,
  items,
  buttonClassName,
  children,
  align = "left",
  heading,
  divided = false,
}: {
  label: string;
  items: PopItem[];
  buttonClassName: string;
  children: React.ReactNode;
  align?: "left" | "right";
  heading?: string;
  /** Kept so older callers still compile; the theme sets the menu's size. */
  large?: boolean;
  /** Hairlines between the items, like Things' Area name menu. */
  divided?: boolean;
  /** Kept so older callers still compile; the theme sets the menu's size. */
  dense?: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ top?: number; bottom?: number; left?: number; right?: number; maxHeight: number } | null>(null);

  useEffect(() => {
    if (!at) return;
    // Opening can nudge a scrolling parent (the computer menu at its bottom); that isn't the
    // person scrolling away, so scrolls in the first moment don't close it.
    const openedAt = Date.now();
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e.type === "scroll" && Date.now() - openedAt < 350) return;
      // Scrolling the menu's own list doesn't close it.
      if (e.type === "scroll" && e.target instanceof Node && menu.current?.contains(e.target)) return;
      setAt(null);
    };
    document.addEventListener("keydown", close);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("keydown", close);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [at]);

  function open() {
    const r = button.current?.getBoundingClientRect();
    if (!r) return;
    // Opens below the button, or above it when there isn't room below.
    // The theme's menu rows: 30px with a mouse, 44px on a touch screen.
    const want = items.length * (matchMedia("(pointer: coarse)").matches ? 44 : 30) + 12 + (heading ? 28 : 0);
    const below = window.innerHeight - r.bottom - 14;
    const above = r.top - 14;
    const up = below < Math.min(want, 240) && above > below;
    const side = align === "right" ? { right: Math.max(8, window.innerWidth - r.right) } : { left: Math.min(Math.max(8, r.left), window.innerWidth - 248) };
    setAt(
      up
        ? { bottom: window.innerHeight - r.top + 6, maxHeight: above, ...side }
        : { top: r.bottom + 6, maxHeight: below, ...side },
    );
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!at}
        aria-label={label}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (at) setAt(null);
          else open();
        }}
        className={buttonClassName}
      >
        {children}
      </button>
      {at &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <button type="button" aria-label="Close menu" tabIndex={-1} className="bare fixed inset-0 z-[59] cursor-default" onClick={() => setAt(null)} />
            <div
              ref={menu}
              role="menu"
              aria-label={label}
              style={{ top: at.top, bottom: at.bottom, left: at.left, right: at.right, maxHeight: Math.max(120, at.maxHeight) }}
              className="menu w-60"
            >
              {heading && <div className="label">{heading}</div>}
              {items.map((it, i) => (
                <div key={`${i}-${it.label}`}>
                {(it.divider || divided) && i > 0 && <hr />}
                <button
                  type="button"
                  role={it.checked === undefined ? "menuitem" : "menuitemradio"}
                  aria-checked={it.checked}
                  onClick={() => {
                    setAt(null);
                    it.onClick();
                  }}
                  className={it.danger ? "danger" : ""}
                >
                  {it.icon && <span className={`flex size-4 items-center justify-center [&_svg]:size-4 ${it.danger ? "" : "text-muted"}`}>{it.icon}</span>}
                  <span className="min-w-0 flex-1 truncate">{it.label}</span>
                  {it.hint && <span className="hint">{it.hint}</span>}
                  {it.checked && (
                    <svg viewBox="0 0 24 24" className="size-[18px] text-accent" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </button>
                </div>
              ))}
            </div>
          </>,
          document.body,
        )}
    </>
  );
}
