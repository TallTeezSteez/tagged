"use client";

// The pieces of the Maintenance item window: the schedule box, the
// "For" row and its picker, the parts tiles, the where-to-buy link, and the next three
// due dates. Scheduling only: no costs, mileage, or service history.

import { useState } from "react";
import { MiniCalendar } from "@/components/card/compact-panel";
import { GlassButton, SectionLabel } from "@/components/card/window";
import {
  BoxIcon,
  CartIcon,
  CheckIcon,
  ChevronDown,
  ChevronRight,
  HandIcon,
  HomeIcon,
  LinkIcon,
  MinusIcon,
  PawIcon,
  PlusIcon,
  TruckIcon,
} from "@/components/icons";
import { CategoryIcon } from "@/components/maintenance-row";
import { addDays, daysFromToday, fromISO, longDate, maintenanceTone, shortDate, todayISO } from "@/lib/dates";
import { countdown, intervalProgress, nextThreeDue } from "@/lib/maintenance";
import { useStore } from "@/lib/store";
import { UNITS, type IntervalUnit, type MaintenanceCategory, type MaintenanceItem, type Parts } from "@/lib/types";

export type ItemFields = Omit<MaintenanceItem, "id">;

const TONE_TEXT = { overdue: "text-err", soon: "text-warn", later: "text-ink" } as const;
const TONE_BAR = { overdue: "bg-err", soon: "bg-warn", later: "bg-accent" } as const;

/** "Sun, Sep 20", with the year when it isn't this year. */
function bigDate(iso: string) {
  const d = fromISO(iso);
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
  });
}

/** A filled lens chip that opens a picker: "4 ▾", "months ▾", "May 20 ▾". */
function Chip({
  label,
  open,
  onClick,
  children,
}: {
  label: string;
  open: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-expanded={open}
      onClick={onClick}
      className="bg-accent hover:bg-accent-hover text-accent-ink flex min-h-10 items-center gap-1 rounded-md px-3.5 text-[15px] font-semibold"
    >
      {children}
      <ChevronDown className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
    </button>
  );
}

type Picking = "count" | "unit" | "last" | "first" | null;

/**
 * Next due in large type with the countdown, a bar from last done → Today → next due,
 * and "Repeats every [4] [months]" / "Last done [May 20] [Today]". Items never done
 * show "First due" instead (and can still get a last done date).
 */
export function ScheduleBox({
  value,
  onChange,
}: {
  value: ItemFields;
  onChange: (patch: Partial<ItemFields>) => void;
}) {
  const [picking, setPicking] = useState<Picking>(null);
  const toggle = (p: Picking) => setPicking((cur) => (cur === p ? null : p));
  const today = todayISO();
  const tone = maintenanceTone(value.next_due);
  const late = tone === "overdue";
  const neverDone = !value.last_done;
  const unitWord = (u: IntervalUnit) => (value.interval_count === 1 ? u.slice(0, -1) : u);
  const label = "w-[104px] shrink-0 text-[15px] font-semibold text-muted";

  return (
    <section
      aria-label="Schedule"
      className={`bg-surface/30 border border-line-soft rounded-2xl px-4 pt-3.5 pb-3 ${late ? "outline-[1.5px] outline-err/70 outline-solid" : ""}`}
    >
      <h2 className="text-[12px] font-semibold tracking-[0.08em] text-muted uppercase">
        {neverDone ? "First due" : "Next due"}
      </h2>
      <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
        <span className={`text-[28px] leading-tight font-semibold tracking-tight ${TONE_TEXT[tone]}`}>
          {bigDate(value.next_due)}
        </span>
        <span className={`text-[14px] font-semibold ${late ? "text-err" : tone === "soon" ? "text-warn" : "text-muted"}`}>
          {countdown(value.next_due)}
        </span>
      </p>

      {!neverDone && <IntervalBar value={value} tone={tone} />}

      <div className="mt-3 flex flex-col gap-2 border-t border-line-soft pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={label}>Repeats every</span>
          <Chip label={`Repeats every ${value.interval_count}. Change`} open={picking === "count"} onClick={() => toggle("count")}>
            {value.interval_count}
          </Chip>
          <Chip label={`${value.interval_unit}. Change`} open={picking === "unit"} onClick={() => toggle("unit")}>
            {unitWord(value.interval_unit)}
          </Chip>
        </div>

        {neverDone && (
          <div className="flex flex-wrap items-center gap-2">
            <span className={label}>First due</span>
            <Chip label={`First due ${shortDate(value.next_due)}. Change`} open={picking === "first"} onClick={() => toggle("first")}>
              {shortDate(value.next_due)}
            </Chip>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <span className={label}>Last done</span>
          {neverDone ? (
            <button
              type="button"
              aria-expanded={picking === "last"}
              onClick={() => toggle("last")}
              className="bg-surface/50 border border-line-soft flex min-h-10 items-center gap-1 rounded-md px-3.5 text-[15px] font-semibold text-ink"
            >
              Never
              <ChevronDown className="size-3.5 text-muted" />
            </button>
          ) : (
            <Chip label={`Last done ${shortDate(value.last_done!)}. Change`} open={picking === "last"} onClick={() => toggle("last")}>
              {shortDate(value.last_done!)}
            </Chip>
          )}
          {value.last_done !== today && (
            <button
              type="button"
              onClick={() => {
                onChange({ last_done: today });
                setPicking(null);
              }}
              className="bg-surface/50 border border-line-soft flex min-h-10 items-center rounded-md px-3.5 text-[14px] font-semibold text-ink"
            >
              Today
            </button>
          )}
        </div>
      </div>

      {picking === "count" && (
        <div className="mt-3 flex items-center justify-center gap-4 border-t border-line-soft pt-3">
          <GlassButton label="Less often" onClick={() => onChange({ interval_count: Math.max(1, value.interval_count - 1) })}>
            <MinusIcon className="size-[18px]" />
          </GlassButton>
          <input
            aria-label="How many"
            inputMode="numeric"
            value={value.interval_count}
            onChange={(e) => {
              const n = parseInt(e.target.value.replace(/\D/g, ""), 10);
              onChange({ interval_count: Number.isNaN(n) ? 1 : Math.min(999, Math.max(1, n)) });
            }}
            className="w-14 bg-transparent text-center text-[26px] font-semibold outline-none"
          />
          <GlassButton label="More often" onClick={() => onChange({ interval_count: Math.min(999, value.interval_count + 1) })}>
            <PlusIcon className="size-[18px]" />
          </GlassButton>
        </div>
      )}

      {picking === "unit" && (
        <div role="group" aria-label="Repeat unit" className="bg-well border border-line-soft mt-3 flex rounded-pill p-[3px]">
          {UNITS.map((u) => {
            const active = u.value === value.interval_unit;
            return (
              <button
                key={u.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onChange({ interval_unit: u.value });
                  setPicking(null);
                }}
                className={`flex min-h-11 flex-1 items-center justify-center rounded-pill text-[14px] font-semibold ${
                  active ? "bg-accent hover:bg-accent-hover text-accent-ink" : "text-ink/80 hover:text-ink"
                }`}
              >
                {u.label}
              </button>
            );
          })}
        </div>
      )}

      {picking === "first" && (
        <div className="mt-3">
          <MiniCalendar
            value={value.next_due}
            onPick={(iso) => {
              onChange({ next_due: iso });
              setPicking(null);
            }}
          />
        </div>
      )}

      {picking === "last" && (
        <div className="mt-3">
          <MiniCalendar
            value={value.last_done}
            max={today}
            shortcuts={[
              { label: "Today", iso: today },
              { label: "Yesterday", iso: addDays(today, -1) },
            ]}
            onPick={(iso) => {
              onChange({ last_done: iso });
              setPicking(null);
            }}
          />
          {!neverDone && (
            <button
              type="button"
              onClick={() => {
                onChange({ last_done: null });
                setPicking(null);
              }}
              className="bg-surface/50 border border-line-soft mt-1 flex min-h-11 w-full items-center justify-center rounded-md text-[14px] font-semibold text-ink"
            >
              Never done
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Last done → Today → Next due, filled up to today. */
function IntervalBar({ value, tone }: { value: ItemFields; tone: keyof typeof TONE_BAR }) {
  const f = intervalProgress(value);
  const late = tone === "overdue";
  return (
    <div className="mt-3">
      <div className="relative h-8">
        {/* Keeps "Today" inside the box at either end. */}
        <span
          className="absolute top-0 text-[11px] font-semibold whitespace-nowrap"
          style={{ left: `${f * 100}%`, transform: `translateX(-${f * 100}%)` }}
        >
          Today
        </span>
        <span className="absolute inset-x-0 bottom-[7px] h-[5px] rounded-pill bg-line" />
        <span className={`absolute bottom-[7px] left-0 h-[5px] rounded-pill ${TONE_BAR[tone]}`} style={{ width: `${f * 100}%` }} />
        <span
          aria-hidden
          className={`absolute bottom-[2px] size-[15px] -translate-x-1/2 rounded-pill border-[3px] bg-[var(--panel)] ${
            late ? "border-err" : tone === "soon" ? "border-warn" : "border-accent"
          }`}
          style={{ left: `clamp(7px, ${f * 100}%, calc(100% - 7px))` }}
        />
      </div>
      <div className="mt-1 flex justify-between text-[12px] leading-tight">
        <span>
          <span className="block font-semibold text-muted">Last done</span>
          <span className="block font-semibold">{shortDate(value.last_done!)}</span>
        </span>
        <span className="text-right">
          <span className="block font-semibold text-muted">Next due</span>
          <span className={`block font-semibold ${late ? "text-err" : ""}`}>{shortDate(value.next_due)}</span>
        </span>
      </div>
    </div>
  );
}

const TYPE_LABEL: Record<MaintenanceCategory, string> = { house: "House", vehicle: "Vehicle", pet: "Pet", other: "Other" };

/** One row: icon, "For · Vehicle", and the picked names, with ›. */
export function ForRow({ value, onOpen }: { value: ItemFields; onOpen: () => void }) {
  const { vehicles, pets } = useStore();
  const list = value.category === "vehicle" ? vehicles : value.category === "pet" ? pets : [];
  const ids = value.category === "vehicle" ? value.vehicle_ids : value.pet_ids;
  const names = list.filter((x) => ids.includes(x.id)).map((x) => x.name).join(", ");
  const kind = value.category === "vehicle" ? "vehicles" : "pets";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="bg-surface/30 border border-line-soft mt-3 flex min-h-16 w-full items-center gap-3 rounded-2xl py-2.5 pr-3 pl-2.5 text-left"
    >
      <span className="bg-accent hover:bg-accent-hover text-accent-ink flex size-10 shrink-0 items-center justify-center rounded-lg">
        <CategoryIcon category={value.category} className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
          For · {TYPE_LABEL[value.category]}
        </span>
        <span className="block truncate text-[16px] font-semibold">
          {list.length || ids.length ? names || <span className="text-muted">Pick {kind}</span> : TYPE_LABEL[value.category]}
        </span>
      </span>
      <ChevronRight className="size-5 text-muted" />
    </button>
  );
}

const TYPES: { value: MaintenanceCategory; label: string; icon: React.ReactNode }[] = [
  { value: "house", label: "House", icon: <HomeIcon className="size-4 lg:size-3.5" /> },
  { value: "vehicle", label: "Vehicle", icon: <TruckIcon className="size-4 lg:size-3.5" /> },
  { value: "pet", label: "Pet", icon: <PawIcon className="size-4 lg:size-3.5" /> },
  { value: "other", label: "Other", icon: <BoxIcon className="size-4 lg:size-3.5" /> },
];

export type ForChoice = Pick<ItemFields, "category" | "vehicle_ids" | "pet_ids">;

/**
 * "What is it for?": the House / Vehicle / Pet / Other track, and for vehicles or pets a
 * checklist (more than one allowed) with "+ Add vehicle" / "+ Add pet", then Done.
 * Picking House or Other hides the list. Shown in a bottom sheet on a phone and as a
 * popover in the side column on a computer.
 */
export function ForPicker({ initial, onDone }: { initial: ForChoice; onDone: (choice: ForChoice) => void }) {
  const { vehicles, pets, actions } = useStore();
  const [category, setCategory] = useState(initial.category);
  const [vehicleIds, setVehicleIds] = useState(initial.vehicle_ids);
  const [petIds, setPetIds] = useState(initial.pet_ids);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");

  const isVehicle = category === "vehicle";
  const list = isVehicle ? vehicles : category === "pet" ? pets : null;
  const ids = isVehicle ? vehicleIds : petIds;
  const setIds = isVehicle ? setVehicleIds : setPetIds;
  const kind = isVehicle ? "vehicle" : "pet";

  function toggle(id: string) {
    if (!list) return;
    // Keep them in the same order as Settings.
    setIds(ids.includes(id) ? ids.filter((x) => x !== id) : list.map((x) => x.id).filter((x) => x === id || ids.includes(x)));
  }

  function add() {
    const trimmed = name.trim();
    if (!trimmed) return setAdding(false);
    const id = isVehicle ? actions.createVehicle(trimmed) : actions.createPet(trimmed);
    setIds([...ids, id]);
    setName("");
    setAdding(false);
  }

  function done() {
    onDone({
      category,
      vehicle_ids: category === "vehicle" ? vehicleIds : [],
      pet_ids: category === "pet" ? petIds : [],
    });
  }

  return (
    <div>
      <div role="group" aria-label="Type" className="bg-well border border-line-soft flex rounded-pill p-[3px]">
        {TYPES.map((t) => {
          const active = t.value === category;
          return (
            <button
              key={t.value}
              type="button"
              aria-pressed={active}
              onClick={() => setCategory(t.value)}
              className={`flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 rounded-pill px-0.5 text-[13px] font-semibold lg:gap-0.5 lg:text-[12px] ${
                active ? "bg-accent hover:bg-accent-hover text-accent-ink" : "text-ink/80 hover:text-ink"
              }`}
            >
              <span className={active ? "" : "text-accent"}>{t.icon}</span>
              {t.label}
            </button>
          );
        })}
      </div>

      {list && (
        <ul className="mt-2">
          {list.length === 0 && !adding && (
            <li className="px-1 py-3 text-[15px] text-muted">No {kind}s yet. Add one below.</li>
          )}
          {list.map((x, i) => {
            const on = ids.includes(x.id);
            return (
              <li key={x.id} className={i > 0 ? "border-t border-line-soft" : ""}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(x.id)}
                  className="flex min-h-13 w-full items-center gap-3 px-1 text-left"
                >
                  <CategoryIcon category={category} className="size-5 text-muted" />
                  <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">{x.name}</span>
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-pill ${
                      on ? "bg-accent hover:bg-accent-hover text-accent-ink" : "border-[1.5px] border-ink/35"
                    }`}
                  >
                    {on && <CheckIcon className="size-3.5" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {list && adding && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
          className="mt-2 flex gap-2"
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={isVehicle ? "Vehicle name" : "Pet's name"}
            aria-label={isVehicle ? "Vehicle name" : "Pet's name"}
            className="bg-field border border-line min-h-11 min-w-0 flex-1 rounded-md px-4 text-[16px] outline-none focus:border-accent"
          />
          <button type="submit" disabled={!name.trim()} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-11 rounded-md px-4 font-semibold">
            Add
          </button>
        </form>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        {list && !adding ? (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="bg-surface/50 border border-line-soft flex min-h-11 items-center gap-1.5 rounded-md px-4 text-[14px] font-semibold text-ink"
          >
            <PlusIcon className="size-4 text-accent" /> Add {kind}
          </button>
        ) : (
          <span />
        )}
        <button type="button" onClick={done} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-11 rounded-md px-6 font-semibold">
          Done
        </button>
      </div>
    </div>
  );
}

const PARTS: { value: Parts; label: string; hint: string; icon: React.ReactNode }[] = [
  { value: "auto_ship", label: "Auto-ship", hint: "Shows up on its own", icon: <BoxIcon className="size-5" /> },
  { value: "order", label: "Order it", hint: "We buy it", icon: <CartIcon className="size-5" /> },
  { value: "none", label: "No parts", hint: "Just labor", icon: <HandIcon className="size-5" /> },
];

/** Auto-ship / Order it / No parts, with their short descriptions. */
export function PartsTiles({ value, onChange }: { value: Parts; onChange: (parts: Parts) => void }) {
  return (
    <section aria-label="Parts or supplies">
      <SectionLabel className="!mt-5">Parts or supplies</SectionLabel>
      <div className="grid grid-cols-3 gap-2">
        {PARTS.map((p) => {
          const active = p.value === value;
          return (
            <button
              key={p.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(p.value)}
              className={`flex min-h-[84px] flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-2 text-center ${
                active ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/30 border border-line-soft"
              }`}
            >
              <span className={active ? "" : "text-accent"}>{p.icon}</span>
              <span className="text-[14px] font-semibold">{p.label}</span>
              <span className={`text-[11px] leading-tight font-semibold ${active ? "" : "text-muted"}`}>{p.hint}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** "https://www.rockauto.com/en/x" → "rockauto.com/en/x" */
function prettyLink(link: string) {
  return link.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
}

/** The where-to-buy link, with Open. Saves when you tap away. */
export function LinkRow({ value, onSave }: { value: string; onSave: (link: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const shown = editing ? draft : prettyLink(value);

  function commit() {
    setEditing(false);
    const t = draft.trim();
    const full = t && !/^https?:\/\//i.test(t) ? `https://${t}` : t;
    if (full !== value) onSave(full);
  }

  return (
    <div className="bg-surface/30 border border-line-soft mt-3 flex min-h-16 items-center gap-3 rounded-2xl py-2 pr-2 pl-4">
      <LinkIcon className="size-5 shrink-0 text-muted" />
      <label className="min-w-0 flex-1">
        <input
          type="url"
          inputMode="url"
          value={shown}
          placeholder="Paste a link"
          onFocus={() => {
            setDraft(value);
            setEditing(true);
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="w-full truncate bg-transparent text-[15px] font-semibold outline-none placeholder:font-semibold placeholder:text-muted"
        />
        <span className="block text-[12px] font-semibold text-muted">Where to buy it</span>
      </label>
      {value && (
        <a
          href={value}
          target="_blank"
          rel="noopener noreferrer"
          className="bg-surface/50 border border-line-soft flex min-h-11 shrink-0 items-center rounded-md px-4 text-[14px] font-semibold text-ink"
        >
          Open
        </a>
      )}
    </div>
  );
}

/** "Next three due dates", worked out from the schedule. */
export function NextThree({ value }: { value: ItemFields }) {
  const dates = nextThreeDue(value);
  return (
    <section aria-label="Next three due dates">
      <SectionLabel className="!mt-4">Next three due dates</SectionLabel>
      <div className="bg-surface/30 border border-line-soft rounded-2xl px-4">
        {dates.map((d, i) => (
          <div
            key={i}
            className={`flex min-h-12 items-center justify-between gap-3 ${i > 0 ? "border-t border-line-soft" : ""}`}
          >
            <span className="text-[14px] font-semibold">{longDate(d.date)}</span>
            <span className="text-[13px] font-semibold text-muted">
              {d.note === "next" ? (daysFromToday(d.date) === 0 ? "today" : "next due") : d.note}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
