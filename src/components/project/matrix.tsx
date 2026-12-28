"use client";

// The Eisenhower Matrix (like TickTick's 2026-11-07; + and ••• per box and Edit
// matrix 2026-11-12). Four boxes; a project shows in the first box whose rules it fits (by
// default TickTick's: High, Medium, Low, no priority). Each box's top right has + (a new project
// that fits the box, with the date window) and ••• (Edit, Group by, Sort by, Order). Dragging a
// project to a box that sets one priority changes its priority (with Undo). Work has the same
// Matrix for Work cards, with its own saved
// views; both draw `MatrixBoard` from a `MatrixSource`.
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CountSquare, DueLabel, Dots, Pie, dueBits } from "@/components/ios";
import { DatePicker, EMPTY_DATE, applyDate, dateValueLabel, type DateValue } from "@/components/project/date-picker";
import { MenuButton, SubRow, type Sub } from "@/components/project/list-view-menus";
import { PrivateMark } from "@/components/project/private-mark";
import { Scrim } from "@/components/scrim";
import { useDoubleTap } from "@/lib/double-tap";
import { DATE_RULES, DEFAULT_QUADS, PRIORITIES, QUAD_COLORS, boxOf, priorityFor, useBoxView, useMatrixViews, type BoxView, type MatrixMode, type MatrixRow, type MatrixView, type PriorityKey, type QuadRule } from "@/lib/matrix";
import { stepsFor, useStore } from "@/lib/store";
import { useCardDrag } from "@/lib/use-card-drag";
import type { Card, Item, Priority } from "@/lib/types";

const PRIORITY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2, none: 3 };
const toPriority = (p: PriorityKey): Priority | null => (p === "none" ? null : p);

function sortRows<T extends MatrixRow>(rows: T[], v: BoxView) {
  const dir = v.order === "asc" ? 1 : -1;
  const key = (c: T): string | number =>
    v.sort === "title"
      ? c.title.toLowerCase()
      : v.sort === "priority"
        ? PRIORITY_RANK[c.priority ?? "none"]
        : v.sort === "created"
          ? c.created_at
          : v.sort === "modified"
            ? c.updated_at ?? c.created_at
            : `${c.due_date ?? "9999"}${c.due_time ?? ""}`;
  return [...rows].sort((a, b) => {
    const x = key(a);
    const y = key(b);
    return (x < y ? -1 : x > y ? 1 : 0) * dir || a.position - b.position;
  });
}

function groupRows<T extends MatrixRow>(rows: T[], v: BoxView, folders: MatrixArea[]): { label: string; rows: T[] }[] {
  if (v.group === "none") return [{ label: "", rows }];
  const label = (c: T) =>
    v.group === "area"
      ? folders.find((f) => f.id === c.folder_id)?.name ?? "No Area"
      : v.group === "priority"
        ? PRIORITIES.find((p) => p.value === (c.priority ?? "none"))!.label
        : c.due_date
          ? new Date(`${c.due_date}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
          : "No date";
  const map = new Map<string, T[]>();
  for (const c of rows) map.set(label(c), [...(map.get(label(c)) ?? []), c]);
  return [...map].map(([l, r]) => ({ label: l, rows: r }));
}

/** An Area as the Matrix shows it (a Personal Area or a Work Area). */
export type MatrixArea = { id: string; name: string; emoji?: string | null };

/** Where the Matrix's rows come from and how it changes them: Personal projects or Work cards. */
export type MatrixSource<T extends MatrixRow> = {
  mode: MatrixMode;
  rows: T[];
  areas: MatrixArea[];
  /** A row's steps, for its pie and the steps-left square. */
  steps: (id: string) => { done: boolean }[];
  open: (row: T) => void;
  setPriority: (id: string, p: Priority | null) => void;
  /** + in a box: makes it and returns its id. */
  create: (title: string, areaId: string | null, priority: Priority | null | undefined, date: DateValue) => string;
  remove: (id: string) => void;
  /** Anything else on the row before the time (Personal's private lock). */
  mark?: (row: T) => React.ReactNode;
};

export function EisenhowerMatrix({ cards, items, onToast }: { cards: Card[]; items: Item[]; onToast: (label: string, undo: () => void) => void }) {
  const router = useRouter();
  const { actions, folders } = useStore();
  const source: MatrixSource<Card> = {
    mode: "personal",
    rows: cards,
    areas: folders,
    steps: (id) => stepsFor(items, id),
    open: (c) => router.push(`/projects/${c.id}`),
    setPriority: (id, p) => actions.updateCard(id, { priority: p }),
    create: (title, area, p, date) => {
      const id = actions.createCard(title, date.date ? "todo" : "someday", area);
      if (p !== undefined) actions.updateCard(id, { priority: p });
      if (date.date || date.remind || date.repeat) applyDate(id, date, actions);
      return id;
    },
    remove: (id) => void actions.deleteCard(id),
    mark: (c) => <PrivateMark card={c} />,
  };
  return <MatrixBoard source={source} onToast={onToast} />;
}

export function MatrixBoard<T extends MatrixRow>({ source, onToast }: { source: MatrixSource<T>; onToast: (label: string, undo: () => void) => void }) {
  const { rows: cards, areas } = source;
  const mv = useMatrixViews(source.mode);
  const quads = mv.quads;
  const { tap, lit } = useDoubleTap();
  const [adding, setAdding] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const boxes = useMemo(() => {
    const out: T[][] = [[], [], [], []];
    for (const c of cards) {
      const b = boxOf(c, quads);
      if (b >= 0) out[b].push(c);
    }
    return out;
  }, [cards, quads]);

  const { ref, target: drag } = useCardDrag<string>({
    place: (_id, _q, index) => index,
    onDrop(to) {
      const card = cards.find((c) => c.id === to.id);
      const i = Number(to.status);
      if (!card || boxOf(card, quads) === i) return;
      const p = priorityFor(quads[i]);
      if (p === undefined) return onToast(`"${quads[i].name}" doesn't set a priority, so it can't move there`, () => {});
      const old = card.priority;
      source.setPriority(card.id, toPriority(p));
      onToast(`Moved to ${quads[i].name}`, () => source.setPriority(card.id, old));
    },
  });

  return (
    <>
      {mv.ready && mv.views.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 px-1">
          {[{ id: "default", name: "Default" }, ...mv.views].map((v) => (
            <button key={v.id} type="button" onClick={() => mv.setPick(v.id)} className={`h-8 rounded-pill px-3 text-[13px] font-semibold ${mv.pick === v.id || (v.id === "default" && !mv.current) ? "bg-accent text-accent-ink" : "bg-surface"}`}>
              {v.name}
            </button>
          ))}
        </div>
      )}
      <div ref={ref} className="mt-4 grid gap-3 md:grid-cols-2">
        {quads.map((q, i) => (
          <Box
            key={i}
            index={i}
            rule={q}
            viewKey={`${source.mode === "work" ? "work." : ""}${mv.current?.id ?? "default"}.${i}`}
            rows={boxes[i]}
            source={source}
            drag={drag}
            lit={lit}
            onOpen={(e, c) => tap(e, c.id, () => source.open(c), "project")}
            onAdd={() => setAdding(i)}
            onEdit={() => setEditing(true)}
          />
        ))}
      </div>
      {adding !== null && <NewInBox rule={quads[adding]} color={QUAD_COLORS[adding]} source={source} onClose={() => setAdding(null)} onToast={onToast} />}
      {editing && <EditMatrix mv={mv} areas={areas} onClose={() => setEditing(false)} />}
    </>
  );
}

function Box<T extends MatrixRow>({
  index,
  rule,
  viewKey,
  rows: inQ,
  source,
  drag,
  lit,
  onOpen,
  onAdd,
  onEdit,
}: {
  index: number;
  rule: QuadRule;
  viewKey: string;
  rows: T[];
  source: MatrixSource<T>;
  drag: { id: string; status: string; index: number; height: number } | null;
  lit: string | null;
  onOpen: (e: React.MouseEvent, c: T) => void;
  onAdd: () => void;
  onEdit: () => void;
}) {
  const [view, setView] = useBoxView(viewKey);
  const color = QUAD_COLORS[index];
  const sorted = sortRows(inQ, view);
  const groups = groupRows(sorted, view, source.areas);
  const rows = sorted.filter((c) => c.id !== drag?.id);
  const here = drag?.status === String(index);
  const slot = drag && <div style={{ height: drag.height }} className="drop-slot rounded-sm" />;

  const opt = <T extends string>(arr: { value: T; label: string }[], cur: T, key: keyof BoxView): Sub["items"] =>
    arr.map((x) => ({ label: x.label, checked: cur === x.value, onClick: () => setView({ [key]: x.value } as Partial<BoxView>) }));
  const GROUPS = [
    { value: "none" as const, label: "None" },
    { value: "area" as const, label: "Area" },
    { value: "date" as const, label: "Date" },
    { value: "priority" as const, label: "Priority" },
  ];
  const SORTS = [
    { value: "date" as const, label: "Date" },
    { value: "title" as const, label: "Title" },
    { value: "priority" as const, label: "Priority" },
    { value: "created" as const, label: "Created time" },
    { value: "modified" as const, label: "Modified time" },
  ];
  const ORDERS = [
    { value: "asc" as const, label: view.sort === "title" ? "A to Z" : "Oldest first" },
    { value: "desc" as const, label: view.sort === "title" ? "Z to A" : "Newest first" },
  ];

  let n = 0;
  return (
    <section
      data-column={String(index)}
      aria-label={rule.name}
      className="flex min-h-[104px] flex-col overflow-hidden rounded-lg border border-line-soft bg-surface/30 md:min-h-[calc((100dvh-250px)/2)]"
      style={{ boxShadow: `inset 0 3px 0 ${color}` }}
    >
      <div className="flex items-center gap-2 pt-2.5 pr-1.5 pb-1 pl-3.5">
        <span className="size-2.5 shrink-0 rounded-pill" style={{ background: color }} />
        <h2 className="min-w-0 flex-1 truncate text-[16px] font-semibold" style={{ color }}>
          {rule.name}
        </h2>
        <span className="text-[13px] font-semibold text-muted tabular-nums">{inQ.length}</span>
        <button type="button" onClick={onAdd} aria-label={`Add to ${rule.name}`} title="Add" className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-surface hover:text-ink">
          <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
        <MenuButton
          label={`${rule.name} options`}
          icon={<Dots width={16} />}
          subs={[
            { key: "Group by", items: opt(GROUPS, view.group, "group") },
            { key: "Sort by", items: opt(SORTS, view.sort, "sort") },
            { key: "Order", items: opt(ORDERS, view.order, "order") },
          ]}
          rows={(open, sub, close) => (
            <>
              <button
                type="button"
                onMouseEnter={() => open("")}
                onClick={() => {
                  close();
                  onEdit();
                }}
              >
                <span className="flex-1">Edit</span>
              </button>
              <hr />
              <SubRow label="Group by" value={GROUPS.find((g) => g.value === view.group)?.label} on={sub === "Group by"} onOpen={() => open("Group by")} />
              <SubRow label="Sort by" value={SORTS.find((g) => g.value === view.sort)?.label} on={sub === "Sort by"} onOpen={() => open("Sort by")} />
              <SubRow label="Order" value={ORDERS.find((g) => g.value === view.order)?.label} on={sub === "Order"} onOpen={() => open("Order")} />
            </>
          )}
        />
      </div>
      <div className="flex flex-1 flex-col px-1.5 pb-2 md:max-h-[calc((100dvh-250px)/2)] md:overflow-y-auto">
        {groups.map((g) => (
          <div key={g.label || "all"}>
            {g.label && <div className="px-2 pt-2 pb-0.5 text-[12px] font-semibold text-muted">{g.label}</div>}
            {g.rows.map((c) => {
              const hidden = c.id === drag?.id;
              const at = hidden ? -1 : n++;
              const st = source.steps(c.id);
              const left = st.filter((x) => !x.done).length;
              const due = dueBits({ due_date: c.due_date, status: "todo" });
              return (
                <div key={c.id} className={hidden ? "contents" : ""}>
                  {here && !hidden && at === drag.index && slot}
                  <div
                    data-card-id={c.id}
                    onDragStart={(e) => e.preventDefault()}
                    className={`flex h-11 items-center gap-[9px] rounded-sm px-2 select-none [-webkit-touch-callout:none] lg:h-[35px] ${hidden ? "hidden" : ""} ${lit === c.id ? "bg-accent-soft" : ""}`}
                  >
                    <Pie fraction={st.length ? st.filter((x) => x.done).length / st.length : 0} late={due?.tone === "late"} size={18} color={due?.tone === "late" ? undefined : color} />
                    <button type="button" onClick={(e) => onOpen(e, c)} className="flex min-w-0 flex-1 items-center gap-2 self-stretch text-left">
                      <span className="min-w-0 truncate text-[16px] font-semibold capitalize lg:text-[15px]">{c.title}</span>
                      {left > 0 && <CountSquare n={left} label={`${left} steps left`} />}
                    </button>
                    {source.mark?.(c)}
                    {c.due_time && <span className="text-[12px] text-muted">{c.due_time.slice(0, 5)}</span>}
                    {due && <DueLabel {...due} />}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        {here && drag.index >= rows.length && slot}
      </div>
    </section>
  );
}

/** + in a box: a new project that fits the box (its priority, its first Area), with the date window. */
function NewInBox<T extends MatrixRow>({ rule, color, source, onClose, onToast }: { rule: QuadRule; color: string; source: MatrixSource<T>; onClose: () => void; onToast: (label: string, undo: () => void) => void }) {
  const folders = source.areas;
  const [title, setTitle] = useState("");
  const [area, setArea] = useState<string>(rule.areas?.find((a) => a !== "none") ?? "");
  const [date, setDate] = useState<DateValue>(() => {
    const today = new Date();
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    // A box about today or tomorrow starts on that day.
    if (rule.date === "today") return { ...EMPTY_DATE, date: iso(today) };
    if (rule.date === "tomorrow") return { ...EMPTY_DATE, date: iso(new Date(today.getTime() + 864e5)) };
    return EMPTY_DATE;
  });
  const [picking, setPicking] = useState(false);
  const p = priorityFor(rule);
  const add = () => {
    if (!title.trim()) return;
    const id = source.create(title, area || null, p === undefined ? undefined : toPriority(p), date);
    onToast(`Added to ${rule.name}`, () => source.remove(id));
    onClose();
  };
  return (
    <>
      <Scrim onClose={onClose}>
        <div role="dialog" aria-label={`New in ${rule.name}`} className="dialog w-[420px] max-w-[calc(100vw-24px)]">
          <header>
            <span className="size-2.5 rounded-pill" style={{ background: color }} />
            {rule.name}
          </header>
          <div className="flex flex-col gap-2.5 p-3.5">
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="What needs doing?"
              aria-label="Title"
              className="h-10 px-2.5 text-[16px]"
            />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setPicking(true)} className={`btn ${date.date ? "text-accent" : ""}`}>
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <rect x="3.5" y="5" width="17" height="15" rx="2" />
                  <path d="M3.5 10h17M8 3v4M16 3v4" />
                </svg>
                {dateValueLabel(date) || "Due date"}
              </button>
              <select aria-label="Area" value={area} onChange={(e) => setArea(e.target.value)} className="h-9 px-2 text-[14px]">
                <option value="">No Area</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.emoji ? `${f.emoji} ` : ""}
                    {f.name}
                  </option>
                ))}
              </select>
              {p !== undefined && <span className="self-center text-[13px] text-muted">Priority: {PRIORITIES.find((x) => x.value === p)!.label}</span>}
            </div>
          </div>
          <footer>
            <span className="grow" />
            <button type="button" onClick={onClose} className="btn">
              Cancel
            </button>
            <button type="button" disabled={!title.trim()} onClick={add} className="btn primary">
              Add
            </button>
          </footer>
        </div>
      </Scrim>
      {picking && (
        <DatePicker
          value={date}
          onClose={() => setPicking(false)}
          onOK={(v) => {
            setDate(v);
            setPicking(false);
          }}
        />
      )}
    </>
  );
}

/** Edit matrix: each box's name, Areas, date and priorities; saved as a view of your own. */
function EditMatrix({ mv, areas: folders, onClose }: { mv: ReturnType<typeof useMatrixViews>; areas: MatrixArea[]; onClose: () => void }) {
  const [which, setWhich] = useState<string>(mv.current?.id ?? "new");
  const start = (id: string): { name: string; quads: QuadRule[] } => {
    const v = mv.views.find((x) => x.id === id);
    return v ? { name: v.name, quads: v.quads } : { name: mv.views.length ? `Matrix ${mv.views.length + 1}` : "My matrix", quads: DEFAULT_QUADS };
  };
  const [name, setName] = useState(() => start(which).name);
  const [quads, setQuads] = useState<QuadRule[]>(() => start(which).quads.map((q) => ({ ...q })));
  const set = (i: number, patch: Partial<QuadRule>) => setQuads((all) => all.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  const switchTo = (id: string) => {
    setWhich(id);
    const s = start(id);
    setName(s.name);
    setQuads(s.quads.map((q) => ({ ...q })));
  };
  const saving = which !== "new" ? which : null;

  return (
    <Scrim onClose={onClose}>
      <div role="dialog" aria-label="Edit matrix" className="dialog w-[620px] max-w-[calc(100vw-24px)]">
        <header>
          Edit matrix
          <span className="grow" />
        </header>
        <div className="flex max-h-[70dvh] flex-col gap-3 overflow-y-auto p-3.5">
          {!mv.ready && <p className="text-[13px] text-warn">Saving Matrix views needs a database change that isn&apos;t applied yet. You can look, but Save won&apos;t keep it.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Which view" value={which} onChange={(e) => switchTo(e.target.value)} className="h-9 px-2 text-[14px]">
              {mv.views.map((v: MatrixView) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
              <option value="new">+ New view</option>
            </select>
            <input aria-label="View name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, like Work or This week" className="h-9 min-w-0 flex-1 px-2.5" />
          </div>
          <p className="hint">A project shows in the first box it fits. Save views to switch between, say, Work and Personal, or a weekly and a monthly plan.</p>
          {quads.map((q, i) => (
            <fieldset key={i} className="rounded-lg border border-line-soft p-3" style={{ boxShadow: `inset 3px 0 0 ${QUAD_COLORS[i]}` }}>
              <input aria-label={`Box ${i + 1} name`} value={q.name} onChange={(e) => set(i, { name: e.target.value })} className="mb-2.5 h-9 w-full px-2.5 font-semibold" style={{ color: QUAD_COLORS[i] }} />
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-[13px] text-muted">
                  Lists
                  <AreaPicker folders={folders} value={q.areas} onChange={(areas) => set(i, { areas })} />
                </label>
                <label className="flex flex-col gap-1 text-[13px] text-muted">
                  Date
                  <select value={q.date} onChange={(e) => set(i, { date: e.target.value as QuadRule["date"] })} className="h-9 px-2 text-[14px] text-ink">
                    {DATE_RULES.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="mt-2.5 text-[13px] text-muted">Priority</div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                <Chip on={!q.priorities} onClick={() => set(i, { priorities: null })}>
                  All
                </Chip>
                {PRIORITIES.map((p) => {
                  const on = !!q.priorities?.includes(p.value);
                  return (
                    <Chip
                      key={p.value}
                      on={on}
                      onClick={() => {
                        const next = on ? (q.priorities ?? []).filter((x) => x !== p.value) : [...(q.priorities ?? []), p.value];
                        set(i, { priorities: next.length ? next : null });
                      }}
                    >
                      {p.label}
                    </Chip>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
        <footer>
          <button type="button" onClick={() => setQuads(DEFAULT_QUADS.map((q) => ({ ...q })))} className="btn">
            Restore
          </button>
          {saving && (
            <button
              type="button"
              onClick={() => {
                void mv.remove(saving);
                onClose();
              }}
              className="btn danger"
            >
              Delete view
            </button>
          )}
          <span className="grow" />
          <button type="button" onClick={onClose} className="btn">
            Cancel
          </button>
          <button
            type="button"
            disabled={!mv.ready || !name.trim()}
            onClick={async () => {
              const id = await mv.save(saving, name.trim(), quads.map((q, i) => ({ ...q, name: q.name.trim() || DEFAULT_QUADS[i].name })));
              mv.setPick(id);
              onClose();
            }}
            className="btn primary"
          >
            Save
          </button>
        </footer>
      </div>
    </Scrim>
  );
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`h-8 rounded-pill px-3 text-[13px] font-semibold ${on ? "bg-accent text-accent-ink" : "bg-surface text-ink"}`}>
      {children}
    </button>
  );
}

/** "All Areas" or some of them (and No Area), as a small drop-down list of ticks. */
export function AreaPicker({ folders, value, onChange }: { folders: MatrixArea[]; value: string[] | null; onChange: (v: string[] | null) => void }) {
  const [open, setOpen] = useState(false);
  const all = [...folders.map((f) => ({ id: f.id, name: `${f.emoji ? `${f.emoji} ` : ""}${f.name}` })), { id: "none", name: "No Area" }];
  const label = !value ? "All Areas" : value.length === 1 ? all.find((a) => a.id === value[0])?.name ?? "1 Area" : `${value.length} Areas`;
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex h-9 w-full items-center rounded-md border border-line px-2.5 text-left text-[14px] text-ink">
        <span className="min-w-0 flex-1 truncate">{label}</span>▾
      </button>
      {open && (
        <div className="menu absolute top-10 left-0 z-10 w-full">
          <button type="button" onClick={() => onChange(null)}>
            <span className="flex-1">All Areas</span>
            {!value && <span className="text-accent">✓</span>}
          </button>
          <hr />
          {all.map((a) => {
            const on = !!value?.includes(a.id);
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  const next = on ? (value ?? []).filter((x) => x !== a.id) : [...(value ?? []), a.id];
                  onChange(next.length ? next : null);
                }}
              >
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
                {on && <span className="text-accent">✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
