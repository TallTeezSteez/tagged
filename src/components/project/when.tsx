"use client";

// "When" for projects, like Things: Today, This Evening, Tomorrow, a picked day, or Someday.
// The When sheet (from the project page's When chip, or a right swipe on a project row on a
// phone), its chip label, and the swipe itself. The day is cards.when_on (card_when migration).
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Scrim } from "@/components/scrim";
import { addDays, fromISO, shortDate, toISO, todayISO } from "@/lib/dates";
import { isEvening } from "@/lib/lists";
import { haptic } from "@/lib/haptic";
import { useStore } from "@/lib/store";
import type { Card, Item, Todo } from "@/lib/types";

/** True once the card_when migration is applied (the column comes back on every card). */
export const whenReady = (cards: Card[]) => cards.some((c) => "when_on" in c);

/** "Today", "This Evening", "Tomorrow", "Fri, Oct 10", or null when it has no When day. */
export function whenLabel(c: Card): string | null {
  if (!c.when_on) return null;
  const today = todayISO();
  if (isEvening(c, today)) return "This Evening";
  if (c.when_on <= today) return "Today";
  if (c.when_on === addDays(today, 1)) return "Tomorrow";
  return shortDate(c.when_on);
}

export function StarGlyph({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.1l-5.7 3.2 1.2-6.4L2.8 9.5l6.4-.8z" />
    </svg>
  );
}

function MoonGlyph({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z" />
    </svg>
  );
}

/** Opens the When sheet for a card; provided by the Projects lists page. */
export const WhenContext = createContext<((card: Card) => void) | null>(null);
/** Swiping a project row left (right to left) starts picking rows; provided by the phone Home. */
export const SelectContext = createContext<((card: Card) => void) | null>(null);

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export type WhenChoice = { date: string | null; evening?: boolean } | "someday";

/** "When?" like Things: a centered card with Today, This Evening, a month to tap a day in,
 *  Someday, and Clear. Works on one project or several picked ones, each with Undo. */
export function WhenSheet({
  card,
  cards: many,
  onClose,
  onDone,
}: {
  card?: Card;
  cards?: Card[];
  onClose: () => void;
  onDone?: (label: string, undo: () => void) => void;
}) {
  const { actions } = useStore();
  const cards = many ?? (card ? [card] : []);
  const name = cards.length === 1 ? cards[0].title : `${cards.length} projects`;
  return (
    <WhenCard
      name={name}
      selected={cards.length === 1 ? (cards[0].when_on ?? null) : null}
      selectedEvening={cards.length === 1 && !!cards[0].when_evening}
      canClear={cards.some((c) => c.when_on)}
      evening
      someday
      reminder={
        cards.length > 0
          ? {
              at: cards.length === 1 ? (cards[0].remind_at ?? null) : null,
              set: (at) => cards.forEach((c) => actions.setReminder("cards", c.id, at)),
            }
          : undefined
      }
      onClose={onClose}
      onPick={(when, label) => {
        const before = cards.map((c) => ({
          id: c.id,
          remind: c.remind_at ?? null,
          was: { when_on: c.when_on ?? null, when_evening: !!c.when_evening, status: c.status, position: c.position },
        }));
        for (const c of cards) actions.setWhen(c.id, when);
        // Undo puts back each one's old day, column, spot and reminder.
        onDone?.(label, () =>
          before.forEach((b) => {
            actions.restoreWhen(b.id, b.was);
            undoReminder((at) => actions.setReminder("cards", b.id, at), b.remind);
          }),
        );
        onClose();
      }}
    />
  );
}

/** The same "When?" card for a checklist step or sub-task: Today, a day, or Clear. A step with
 *  a day of today or earlier shows in the Today list until it's checked off (step_when). */
export function StepWhenSheet({ item, onClose, onDone }: { item: Item; onClose: () => void; onDone?: (label: string, undo: () => void) => void }) {
  const { actions } = useStore();
  return (
    <DayWhenSheet
      name={item.title}
      value={item.when_on ?? null}
      onClose={onClose}
      onDone={onDone}
      onSet={(day) => actions.updateItem(item.id, { when_on: day })}
      reminder={{ at: item.remind_at ?? null, set: (at) => actions.setReminder("checklist_items", item.id, at) }}
    />
  );
}

/** An Area to-do's When?, the same as a project's: Today, This Evening, a day, Someday, a
 *  reminder and Clear, with Undo. Before the todo_when migration it's the day-only card. */
export function TodoWhenSheet({ todo, onClose, onDone }: { todo: Todo; onClose: () => void; onDone?: (label: string, undo: () => void) => void }) {
  const { actions, todoWhenReady } = useStore();
  const reminder = { at: todo.remind_at ?? null, set: (at: string | null) => actions.setReminder("todos", todo.id, at) };
  if (!todoWhenReady)
    return <DayWhenSheet name={todo.title} value={todo.when_on} onSet={(day) => actions.updateTodo(todo.id, { when_on: day })} reminder={reminder} onClose={onClose} onDone={onDone} />;
  return (
    <WhenCard
      name={todo.title}
      selected={todo.when_on}
      selectedEvening={!!todo.when_evening}
      canClear={!!todo.when_on || !!todo.someday}
      evening
      someday
      reminder={reminder}
      onClose={onClose}
      onPick={(when, label) => {
        const was = { when_on: todo.when_on, when_evening: !!todo.when_evening, someday: !!todo.someday };
        const wasAt = reminder.at;
        actions.updateTodo(
          todo.id,
          when === "someday" ? { when_on: null, when_evening: false, someday: true } : { when_on: when.date, when_evening: !!when.evening && !!when.date, someday: false },
        );
        onDone?.(label, () => {
          actions.updateTodo(todo.id, was);
          undoReminder(reminder.set, wasAt);
        });
        onClose();
      }}
    />
  );
}

/** "When?" with just Today, a day and Clear, for anything that only has a day (a step, a to-do). */
export function DayWhenSheet({
  name,
  value,
  onSet,
  onClose,
  onDone,
  reminder,
}: {
  name: string;
  value: string | null;
  onSet: (day: string | null) => void;
  onClose: () => void;
  onDone?: (label: string, undo: () => void) => void;
  reminder?: Reminder;
}) {
  return (
    <WhenCard
      name={name}
      selected={value}
      canClear={!!value}
      reminder={reminder}
      onClose={onClose}
      onPick={(when, label) => {
        if (when === "someday") return;
        onSet(when.date);
        // Undo puts back the old day and the old reminder (picking a day may have moved it).
        const was = reminder?.at ?? null;
        onDone?.(label, () => {
          onSet(value);
          if (reminder) undoReminder(reminder.set, was);
        });
        onClose();
      }}
    />
  );
}

type Reminder = { at: string | null; set: (at: string | null) => void };

/** Undo puts a reminder back as it was, unless it's already in the past (it was sent, and
 *  putting it back would send it again). */
export function undoReminder(set: (at: string | null) => void, was: string | null) {
  if (!was || new Date(was).getTime() > Date.now()) set(was);
}

/** "5:00 PM" from an ISO time, in this device's time zone. */
export function reminderTime(at: string) {
  return new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function WhenCard({
  name,
  selected,
  selectedEvening = false,
  canClear,
  evening = false,
  someday = false,
  reminder,
  onPick: pickDay,
  onClose,
}: {
  name: string;
  selected: string | null;
  /** The picked day is This Evening (Set keeps it there). */
  selectedEvening?: boolean;
  canClear: boolean;
  evening?: boolean;
  someday?: boolean;
  /** "+ Add Reminder" like Things (item_reminders migration): a time on the picked day. */
  reminder?: Reminder;
  onPick: (when: WhenChoice, label: string) => void;
  onClose: () => void;
}) {
  const [time, setTime] = useState<string | null>(reminder?.at ? new Date(reminder.at).toTimeString().slice(0, 5) : null);
  // Picking a day keeps the reminder time on that day; Someday or Clear drop it.
  const onPick = (when: WhenChoice, label: string) => {
    if (reminder) {
      if (when !== "someday" && when.date && time) reminder.set(new Date(`${when.date}T${time}`).toISOString());
      else if (reminder.at) reminder.set(null);
    }
    pickDay(when, time && when !== "someday" && when.date ? `${label} · ${reminderTime(new Date(`${when.date}T${time}`).toISOString())}` : label);
  };
  const today = todayISO();
  const start = fromISO(today);
  const [month, setMonth] = useState({ y: start.getFullYear(), m: start.getMonth() });
  const pick = onPick;
  const reminderDay = selected && selected >= todayISO() ? selected : todayISO();

  const first = new Date(month.y, month.m, 1);
  const days = new Date(month.y, month.m + 1, 0).getDate();
  const thisMonth = month.y === start.getFullYear() && month.m === start.getMonth();
  const cells: (string | null)[] = [...Array(first.getDay()).fill(null)];
  for (let d = 1; d <= days; d++) cells.push(toISO(new Date(month.y, month.m, d)));
  // Whole weeks already past (this month) aren't shown.
  while (cells.length >= 7 && cells.slice(0, 7).every((c) => !c || c < today)) cells.splice(0, 7);
  const shift = (n: number) => {
    const d = new Date(month.y, month.m + n, 1);
    setMonth({ y: d.getFullYear(), m: d.getMonth() });
  };
  const row = "flex min-h-[46px] w-full items-center gap-3 rounded-lg px-2 text-left text-[17px] font-semibold active:bg-well";

  return (
    <Scrim onClose={onClose} className="px-4">
      <div
        role="dialog"
        aria-label="When?"
        className="dialog w-full max-w-[380px] overflow-y-auto p-4"
      >
        <div className="relative flex h-10 items-center justify-center">
          <h2 className="text-[17px] font-semibold">When?</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="absolute right-0 flex size-9 items-center justify-center rounded-pill bg-well text-[18px] text-muted">
            ✕
          </button>
        </div>
        <p className="truncate pb-1 text-center text-[13px] text-muted capitalize">{name}</p>
        <button type="button" className={row} onClick={() => pick({ date: today }, `${name}: Today`)}>
          <StarGlyph className="size-5 text-yellow" /> Today
        </button>
        {evening && (
          <button type="button" className={row} onClick={() => pick({ date: today, evening: true }, `${name}: This Evening`)}>
            <MoonGlyph className="size-5 text-lavender" /> This Evening
          </button>
        )}
        <div className="mt-1 px-1">
          <div className="flex items-center justify-between px-1 pb-1">
            <span className="text-[13px] font-semibold text-muted">{first.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</span>
            <span className="flex gap-1">
              <button type="button" aria-label="Previous month" disabled={thisMonth} onClick={() => shift(-1)} className="flex size-8 items-center justify-center rounded-pill text-accent disabled:opacity-30">
                ‹
              </button>
              <button type="button" aria-label="Next month" onClick={() => shift(1)} className="flex size-8 items-center justify-center rounded-pill text-accent">
                ›
              </button>
            </span>
          </div>
          <div className="grid grid-cols-7 text-center">
            {WEEKDAYS.map((w) => (
              <span key={w} className="pb-1 text-[12px] font-semibold text-muted">
                {w}
              </span>
            ))}
            {cells.map((iso, i) =>
              !iso || iso < today ? (
                <span key={i} className="h-10" />
              ) : (
                <button
                  key={iso}
                  type="button"
                  aria-label={iso === today ? "Today" : shortDate(iso)}
                  onClick={() => (iso === today ? pick({ date: today }, `${name}: Today`) : pick({ date: iso }, `${name}: ${shortDate(iso)}`))}
                  className={`flex h-10 items-center justify-center rounded-pill text-[16px] font-semibold active:bg-well ${
                    selected === iso ? "bg-accent-soft text-accent" : ""
                  }`}
                >
                  {iso === today ? <StarGlyph className="size-4 text-muted" /> : Number(iso.slice(8))}
                </button>
              ),
            )}
          </div>
        </div>
        {someday && (
          <button type="button" className={`${row} mt-1`} onClick={() => pick("someday", `${name}: Someday`)}>
            <svg viewBox="0 0 24 24" className="size-5 text-rosewater" fill="currentColor" aria-hidden>
              <path d="M4 6h16v4H4zM5 11h14v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zm4 2v2h6v-2z" />
            </svg>
            Someday
          </button>
        )}
        {reminder &&
          (time === null ? (
            <button type="button" className={`${row} text-muted`} onClick={() => setTime("09:00")}>
              <span className="flex size-5 items-center justify-center text-[20px] leading-none">+</span>
              Add Reminder
            </button>
          ) : (
            <div className={`${row} gap-2`}>
              <svg viewBox="0 0 24 24" className="size-5 text-accent" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" />
              </svg>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value || null)}
                aria-label="Reminder time"
                className="min-w-0 flex-1 rounded-sm bg-well px-2 py-1.5 text-[16px] outline-none"
              />
              <button
                type="button"
                onClick={() => pick({ date: reminderDay, evening: selectedEvening && reminderDay === selected }, `${name}: reminder set`)}
                className="bg-accent hover:bg-accent-hover text-accent-ink h-9 rounded-md px-3.5 text-[14px] font-semibold"
              >
                Set
              </button>
              <button
                type="button"
                aria-label="Remove reminder"
                onClick={() => {
                  setTime(null);
                  if (reminder.at) reminder.set(null);
                }}
                className="flex size-9 items-center justify-center rounded-pill bg-well text-muted"
              >
                ✕
              </button>
            </div>
          ))}
        {canClear && (
          <button type="button" onClick={() => pick({ date: null }, `${name}: When cleared`)} className={`${row} text-err`}>
            <span className="flex size-5 items-center justify-center text-[15px]">✕</span>
            Clear
          </button>
        )}
      </div>
    </Scrim>
  );
}

/** On a step with a When day: a gold ★ when it's in Today, else its day. */
/** A step or sub-task row's When mark: only the gold ★ while it's in Today (a day of today or
 *  earlier); nothing otherwise. Tapping the ★ opens the When? card;
 *  to set a day, swipe the row right, or pick rows and use When. */
/** The Today ★ before a title (projects, steps, sub-tasks, to-dos, Work rows): one size
 *  everywhere, like Things'. */
export const TODAY_STAR = "size-5 shrink-0 text-yellow lg:size-5";

export function StepWhenButton({ item, onOpen, compact = false }: { item: Item; onOpen: () => void; compact?: boolean }) {
  if (!item.when_on || item.when_on > todayISO()) return null;
  return (
    <button
      type="button"
      aria-label={`In Today: ${item.title}. Change When`}
      title="Change When"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onOpen();
      }}
      className={`flex shrink-0 items-center justify-center ${compact ? "h-8" : "h-11 min-w-9"}`}
    >
      <StarGlyph className={compact ? TODAY_STAR : "size-3.5 shrink-0 text-yellow"} />
    </button>
  );
}

export function StepWhenTag({ iso, evening = false }: { iso: string; evening?: boolean }) {
  if (evening && iso <= todayISO())
    return (
      <span className="shrink-0 text-[15px] leading-none text-lavender" aria-label="In This Evening">
        ☾
      </span>
    );
  return iso <= todayISO() ? (
    <StarGlyph className={TODAY_STAR} />
  ) : (
    <span className="shrink-0 text-[12px] font-semibold text-muted lg:text-[11px]">{shortDate(iso)}</span>
  );
}

/** A row that swipes, like Things: swipe right (left to right) for When (amber, from the left
 *  edge), swipe left (right to left) to start picking rows (blue, from the right edge) where
 *  the page allows it. Taps and up-and-down scrolling still work; a swipe never opens the row. */
export function SwipeRow({
  onWhen,
  onSelect,
  children,
}: {
  onWhen?: () => void;
  onSelect?: () => void;
  children: React.ReactNode;
}) {
  // The swipe moves the row straight on the screen (transform only, once per frame), not
  // through React state, so the row and its neighbors never re-render while the finger moves.
  const rowRef = useRef<HTMLDivElement>(null);
  const whenRef = useRef<HTMLDivElement>(null);
  const selectRef = useRef<HTMLDivElement>(null);
  const g = useRef({ x: 0, y: 0, dx: 0, on: false, locked: false, moved: false, armed: false, frame: 0 });
  const fns = useRef({ onWhen, onSelect });
  useEffect(() => {
    fns.current = { onWhen, onSelect };
  });
  const canWhen = !!onWhen;
  const canSelect = !!onSelect;

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const s = g.current;
    const TRIGGER = 80;
    const MAX = 120;
    // Past MAX the row follows with resistance instead of stopping dead.
    const limit = (x: number) => {
      const cap = x > 0 ? (fns.current.onWhen ? MAX : 0) : fns.current.onSelect ? MAX : 0;
      const a = Math.abs(x);
      const v = a <= cap ? a : cap === 0 ? 0 : cap + (a - cap) * 0.25;
      return Math.sign(x) * v;
    };
    const paint = () => {
      s.frame = 0;
      const x = limit(s.dx);
      const t = x ? `translate3d(${x}px,0,0)` : "";
      row.style.transform = t;
      const w = whenRef.current;
      const sel = selectRef.current;
      if (w) {
        w.style.transform = x > 0 ? t : "";
        w.dataset.armed = x >= TRIGGER ? "1" : "";
      }
      if (sel) {
        sel.style.transform = x < 0 ? t : "";
        sel.dataset.armed = x <= -TRIGGER ? "1" : "";
      }
      // A light tap each time the swipe passes the point where letting go will act.
      const armed = x >= TRIGGER || x <= -TRIGGER;
      if (armed && !s.armed) haptic();
      s.armed = armed;
    };
    const layers = () => [row, whenRef.current, selectRef.current].filter((el): el is HTMLDivElement => !!el);
    const schedule = () => {
      if (!s.frame) s.frame = requestAnimationFrame(paint);
    };
    const settle = () => {
      if (s.frame) cancelAnimationFrame(s.frame);
      s.frame = 0;
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      for (const el of layers()) {
        el.style.transition = calm ? "none" : "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)";
        el.style.transform = "";
        delete el.dataset.armed;
      }
      // Only the row's own slide counts: a button inside it ending its own color fade bubbles
      // up here too, and would cut the slide short.
      const slid = (e: TransitionEvent) => {
        if (e.target === row) done();
      };
      const done = () => {
        row.removeEventListener("transitionend", slid);
        for (const el of layers()) {
          el.style.transition = "";
          el.style.willChange = "";
        }
      };
      row.addEventListener("transitionend", slid);
      // Reduce Motion, or nothing moved: no transitionend comes, so finish anyway.
      setTimeout(done, 320);
    };
    const dragging = () =>
      document.documentElement.classList.contains("card-dragging") || document.body.classList.contains("card-dragging");

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      s.x = e.touches[0].clientX;
      s.y = e.touches[0].clientY;
      s.dx = 0;
      s.on = true;
      s.locked = false;
      s.moved = false;
      s.armed = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!s.on) return;
      // A press-and-hold drag of the row (useCardDrag) isn't a swipe.
      if (dragging()) {
        s.on = false;
        if (s.locked) {
          s.dx = 0;
          settle();
        }
        return;
      }
      const x = e.touches[0].clientX - s.x;
      const y = e.touches[0].clientY - s.y;
      if (!s.locked) {
        // Wait for a clear direction (10px) before deciding: mostly up-and-down is a scroll.
        if (Math.abs(x) < 10 && Math.abs(y) < 10) return;
        if (Math.abs(y) >= Math.abs(x)) {
          s.on = false;
          return;
        }
        s.locked = true;
        s.moved = true;
        // Measure from here so the row doesn't jump by the 10px it waited for.
        s.x += Math.sign(x) * 10;
        for (const el of layers()) {
          el.style.transition = "none";
          el.style.willChange = "transform";
        }
      }
      s.dx = e.touches[0].clientX - s.x;
      schedule();
    };
    const onEnd = () => {
      if (!s.on) return;
      s.on = false;
      if (!s.locked) return;
      const went = limit(s.dx);
      s.dx = 0;
      settle();
      if (went >= TRIGGER) fns.current.onWhen?.();
      else if (went <= -TRIGGER) fns.current.onSelect?.();
    };
    const onCancel = () => {
      if (!s.on) return;
      s.on = false;
      s.dx = 0;
      if (s.locked) settle();
    };
    row.addEventListener("touchstart", onStart, { passive: true });
    row.addEventListener("touchmove", onMove, { passive: true });
    row.addEventListener("touchend", onEnd);
    row.addEventListener("touchcancel", onCancel);
    return () => {
      row.removeEventListener("touchstart", onStart);
      row.removeEventListener("touchmove", onMove);
      row.removeEventListener("touchend", onEnd);
      row.removeEventListener("touchcancel", onCancel);
      if (s.frame) cancelAnimationFrame(s.frame);
    };
  }, [canWhen, canSelect]);

  if (!canWhen && !canSelect) return <>{children}</>;
  return (
    // data-no-swipe: a card window's tab swipe leaves these rows to their own swipe.
    <div data-no-swipe className="relative min-w-0 flex-1 overflow-hidden">
      {/* Each color is a full-width strip parked just off the row's edge that slides in with
          the row (transform only, so nothing re-lays out); its word shows once the swipe would
          trigger. */}
      {canWhen && (
        <div
          ref={whenRef}
          aria-hidden
          className="swipe-action pointer-events-none absolute inset-y-0 right-full flex w-full items-center justify-end gap-1.5 bg-yellow pr-4 text-[15px] font-semibold text-accent-ink"
        >
          <span className="swipe-word">When</span>
          <StarGlyph className="size-5 shrink-0" />
        </div>
      )}
      {canSelect && (
        <div
          ref={selectRef}
          aria-hidden
          className="swipe-action pointer-events-none absolute inset-y-0 left-full flex w-full items-center gap-1.5 bg-blue pl-4 text-[15px] font-semibold text-accent-ink"
        >
          <span className="flex size-5 shrink-0 items-center justify-center rounded-pill border-2 border-paper text-[11px]">✓</span>
          <span className="swipe-word">Select</span>
        </div>
      )}
      <div
        ref={rowRef}
        className="relative touch-pan-y"
        onClickCapture={(e) => {
          // A swipe isn't a tap: don't open the row.
          if (g.current.moved) {
            e.preventDefault();
            e.stopPropagation();
            g.current.moved = false;
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** A project row: swipe right for When, left to start picking (on the phone Home), like Things. */
export function SwipeWhen({ card, children }: { card: Card; children: React.ReactNode }) {
  const openWhen = useContext(WhenContext);
  const select = useContext(SelectContext);
  // Finished or archived projects don't get a When day.
  const live = card.status !== "done" && !card.archived_at;
  return (
    <SwipeRow onWhen={openWhen && live ? () => openWhen(card) : undefined} onSelect={select ? () => select(card) : undefined}>
      {children}
    </SwipeRow>
  );
}
