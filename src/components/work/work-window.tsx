"use client";

// The open Work card: a full-screen sheet
// on a phone with one section at a time (Steps / Notes / Links / History), a two-column
// window on a computer (main column left, a 380px side column right).

import { WorkAreaMark } from "@/components/area-icon";
import { useState } from "react";
import { AutoTextarea } from "@/components/auto-textarea";
import { Checklist, CountBadge } from "@/components/card/checklist";
import { DatePicker, EMPTY_DATE, dateFields, dateValueOf, remindLabel, repeatLabel } from "@/components/project/date-picker";
import {
  CardWindow,
  DoneCircle,
  GlassButton,
  MoreMenu,
  SectionLabel,
  TabBar,
  TitleField,
  useIsDesktop,
} from "@/components/card/window";
import {
  ArchiveIcon,
  CalendarIcon,
  CheckIcon,
  ChecklistIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClockIcon,
  ExternalIcon,
  FlagIcon,
  FolderIcon,
  LinkIcon,
  NoteIcon,
  PlusIcon,
  RestoreIcon,
  TrashIcon,
  UserIcon,
  XIcon,
} from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { useUndoToast } from "@/components/undo-toast";
import { ChoiceTrack, PRIORITY_CHOICES } from "@/components/choice-track";
import { addDays, daysFromToday, historyTimestamp, shortDate } from "@/lib/dates";
import type { Priority } from "@/lib/types";
import {
  byWorkPriorityThenPosition,
  isHttpsUrl,
  linkKind,
  stepsOf,
  subtasksOf,
  useWorkActivity,
  useWorkBoard,
  workActivityLine,
  workStatusLabel,
  type WorkCard,
  type WorkItem,
  type WorkPerson,
  type WorkStatus,
} from "@/lib/work-board";
import { OwnerAvatar, WorkColumnDots } from "./work-bits";

type Section = "steps" | "notes" | "links" | "history";

export function WorkCardWindow({ card, onClose, pane = false }: { card: WorkCard; onClose: () => void; /** In the right pane of a Work list (2026-11-12): no window, one column. */ pane?: boolean }) {
  const isDesktop = useIsDesktop();
  const desktop = isDesktop && !pane;
  const { cards, areas, people, items, links, actions } = useWorkBoard();
  const [section, setSection] = useState<Section>("steps");
  const [sheet, setSheet] = useState<"area" | "owner" | null>(null);
  const [subFor, setSubFor] = useState<string | null>(null);
  const [toast, showToast] = useUndoToast(
    "bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5.5rem)] lg:bottom-8",
    "z-[60]",
  );

  const steps = stepsOf(items, card.id);
  const stepsLeft = steps.filter((s) => !s.done).length;
  const cardLinks = links.filter((l) => l.card_id === card.id);
  const area = areas.find((a) => a.id === card.area_id);
  const owner = people.find((p) => p.id === card.owner_id);
  const update = (patch: Parameters<typeof actions.updateCard>[1]) => actions.updateCard(card.id, patch);
  const isDone = card.status === "done";
  const subStep = subFor ? steps.find((s) => s.id === subFor) : undefined;

  // Checking the card moves it to Done; unchecking a Done card moves it to Up Next. Undo
  // puts it back exactly where it was.
  function toggleDone() {
    const from = card.status;
    const column = cards.filter((c) => c.status === from && !c.archived_at).sort(byWorkPriorityThenPosition);
    const after = column[column.findIndex((c) => c.id === card.id) + 1]?.id ?? null;
    const to: WorkStatus = isDone ? "todo" : "done";
    actions.moveCard(card.id, to);
    showToast(`Moved to ${workStatusLabel(to)}`, () => actions.moveCard(card.id, from, after));
  }

  const top = (
    <>
      <div className="flex items-center justify-between gap-2 pt-1 lg:pt-0">
        <GlassButton label="Close" onClick={onClose}>
          <ChevronDown />
        </GlassButton>
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            aria-label={`Area: ${area?.name ?? "none"}. Change`}
            onClick={() => setSheet("area")}
            className="bg-surface/50 border border-line-soft flex min-h-11 max-w-[60%] items-center gap-1.5 rounded-md px-4 text-[15px] font-semibold text-ink"
          >
            {area ? (
              <WorkAreaMark area={area} size={14} />
            ) : (
              <FolderIcon className="size-[18px] text-accent" />
            )}
            <span className="truncate">{area?.name ?? "No Area"}</span>
            <ChevronDown className="size-4 text-muted" />
          </button>
          <span className="text-[13px] font-semibold text-muted">Work</span>
        </div>
        <MoreMenu
          items={[
            card.archived_at
              ? { label: "Restore card", icon: <RestoreIcon />, onClick: () => actions.restoreCard(card.id) }
              : {
                  label: "Archive card",
                  icon: <ArchiveIcon />,
                  onClick: () => {
                    actions.archiveCard(card.id);
                    onClose();
                  },
                },
            {
              label: "Delete card",
              icon: <TrashIcon />,
              danger: true,
              onClick: () => {
                if (!confirm(`Delete "${card.title}"? Its steps and links go too. This can't be undone.`)) return;
                actions.deleteCard(card.id);
                onClose();
              },
            },
          ]}
        />
      </div>

      {card.archived_at && (
        <div className="bg-surface/30 border border-line-soft mt-3 flex items-center justify-between gap-3 rounded-lg py-1.5 pr-1.5 pl-4">
          <span className="text-[15px] text-muted">This card is archived.</span>
          <button
            type="button"
            onClick={() => actions.restoreCard(card.id)}
            className="bg-surface/50 border border-line-soft flex min-h-11 items-center gap-1.5 rounded-md px-4 font-semibold text-ink"
          >
            <RestoreIcon className="size-4 text-accent" /> Restore
          </button>
        </div>
      )}

      <div className="mt-4 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <TitleField label="Card title" value={card.title} onSave={(title) => update({ title })} />
        </div>
        <div className="pt-1.5">
          <DoneCircle done={isDone} label={isDone ? "Move back to Up Next" : "Mark done"} onToggle={toggleDone} />
        </div>
      </div>
    </>
  );

  const checklist = (
    <Checklist
      heading="Checklist"
      items={steps}
      column="steps"
      addLabel="Add step"
      addPlaceholder="Step name"
      onAdd={(title) => actions.addItem(card.id, title)}
      onToggle={(s) => actions.toggleItem(s.id)}
      onMove={actions.moveItem}
      fold={!desktop}
      trailing={(step) => {
        const subs = subtasksOf(items, step.id);
        return (
          <>
            {subs.length > 0 && (
              <CountBadge>
                {subs.filter((s) => s.done).length} of {subs.length}
              </CountBadge>
            )}
            {/* Only the arrow opens a step's sub-tasks. */}
            <button
              type="button"
              aria-label={`Open ${step.title}`}
              onClick={() => setSubFor(step.id)}
              className="-mr-1 flex size-11 shrink-0 items-center justify-center"
            >
              <ChevronRight className="size-5 text-muted" />
            </button>
          </>
        );
      }}
    />
  );

  const notes = (
    <section aria-label="Notes">
      <SectionLabel>Notes</SectionLabel>
      <div className="bg-surface/30 border border-line-soft rounded-2xl px-4 py-3">
        <AutoTextarea
          ariaLabel="Notes"
          value={card.notes}
          placeholder="Anything worth remembering. Keep customer and employee details in your work OneDrive and add a link instead."
          onSave={(notes) => update({ notes })}
          className="min-h-16 text-[16px] leading-relaxed"
        />
      </div>
    </section>
  );

  const linksSection = <LinksSection cardId={card.id} />;
  const history = <WorkHistory cardId={card.id} shown={desktop ? 5 : 3} />;
  const panel = (
    <CompactPanel
      card={card}
      people={people}
      desktop={desktop}
      onPickOwner={() => setSheet("owner")}
      onUpdate={update}
      onDate={(v) => actions.setDate(card.id, dateFields(v))}
      onMove={(status) => actions.moveCard(card.id, status)}
    />
  );

  const Shell = pane ? PaneShell : CardWindow;
  return (
    <Shell label={card.title} onClose={onClose}>
      <div className={pane ? "px-6 pt-6 pb-16" : "min-h-0 flex-1 overflow-y-auto px-4 pb-32 lg:px-7 lg:pt-5 lg:pb-8"}>
        {pane ? (
          <div className="flex max-w-[760px] flex-col gap-1 pr-16">
            {top}
            <div className="mt-2">{panel}</div>
            {checklist}
            {notes}
            {linksSection}
            {history}
          </div>
        ) : desktop ? (
          <div className="grid grid-cols-[minmax(0,1fr)_380px] gap-7">
            <div className="min-w-0">
              {top}
              {checklist}
              {notes}
            </div>
            <div className="min-w-0">
              {panel}
              {linksSection}
              {history}
            </div>
          </div>
        ) : (
          <>
            {top}
            <div className="mt-4">{panel}</div>
            <div className="tab-panel">{{ steps: checklist, notes, links: linksSection, history }[section]}</div>
          </>
        )}
      </div>

      {!desktop && !pane && (
        <TabBar<Section>
          value={section}
          onChange={setSection}
          tabs={[
            { value: "steps", label: "Steps", icon: <ChecklistIcon />, badge: stepsLeft },
            { value: "notes", label: "Notes", icon: <NoteIcon /> },
            { value: "links", label: "Links", icon: <LinkIcon />, badge: cardLinks.length },
            { value: "history", label: "History", icon: <ClockIcon /> },
          ]}
        />
      )}
      {toast}

      {sheet === "area" && (
        <Sheet open title="Area" onClose={() => setSheet(null)}>
          <div className="flex flex-col gap-1">
            {[{ id: null, name: "No Area", color: "", emoji: null as string | null }, ...areas].map((a) => {
              const active = (a.id ?? null) === (card.area_id ?? null);
              return (
                <button
                  key={a.id ?? "none"}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    update({ area_id: a.id });
                    setSheet(null);
                  }}
                  className={`flex min-h-12 items-center gap-3 rounded-lg px-4 text-left text-[16px] font-semibold ${
                    active ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/50 border border-line-soft"
                  }`}
                >
                  {a.id && <WorkAreaMark area={a} size={14} />}
                  {a.name}
                </button>
              );
            })}
          </div>
        </Sheet>
      )}
      {sheet === "owner" && (
        <Sheet open title="Owner" onClose={() => setSheet(null)}>
          <div className="flex flex-col gap-1">
            {[null, ...people].map((p) => {
              const active = (p?.id ?? null) === (card.owner_id ?? null);
              return (
                <button
                  key={p?.id ?? "none"}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    update({ owner_id: p?.id ?? null });
                    setSheet(null);
                  }}
                  className={`flex min-h-12 items-center gap-3 rounded-lg px-4 text-left text-[16px] font-semibold ${
                    active ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/50 border border-line-soft"
                  }`}
                >
                  {p ? <OwnerAvatar person={p} className="size-7 text-[10px]" /> : <UserIcon className="size-5" />}
                  {p?.name ?? "No owner"}
                </button>
              );
            })}
          </div>
        </Sheet>
      )}
      {subStep && (
        <Sheet open title={subStep.title} onClose={() => setSubFor(null)}>
          <SubtaskList step={subStep} owner={owner} />
        </Sheet>
      )}
    </Shell>
  );
}

/** The right pane's plain box, in place of the window. */
function PaneShell({ label, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div role="region" aria-label={label} className="min-w-0">
      {children}
    </div>
  );
}

/** A step's sub-tasks, in a sheet opened from the step's arrow. */
function SubtaskList({ step }: { step: WorkItem; owner?: WorkPerson }) {
  const { items, actions } = useWorkBoard();
  const subs = subtasksOf(items, step.id);
  return (
    <div className="-mt-3">
      <Checklist
        heading="Sub-tasks"
        items={subs}
        column="subtasks"
        addLabel="Add sub-task"
        addPlaceholder="Sub-task name"
        onAdd={(title) => actions.addItem(step.card_id, title, step.id)}
        onToggle={(s) => actions.toggleItem(s.id)}
        onMove={actions.moveItem}
        fold={false}
        trailing={(s) => (
          <button
            type="button"
            aria-label={`Delete ${s.title}`}
            onClick={() => actions.deleteItem(s.id)}
            className="-mr-1 flex size-11 shrink-0 items-center justify-center text-err"
          >
            <TrashIcon className="size-4" />
          </button>
        )}
      />
      <button
        type="button"
        onClick={() => {
          if (confirm(`Delete the step "${step.title}" and its sub-tasks?`)) actions.deleteItem(step.id);
        }}
        className="bg-surface/50 border border-line-soft mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-md font-semibold text-err"
      >
        <TrashIcon className="size-4" /> Delete step
      </button>
    </div>
  );
}

/** Due date, owner, priority, and the column dots. */
function CompactPanel({
  card,
  people,
  desktop,
  onPickOwner,
  onUpdate,
  onDate,
  onMove,
}: {
  card: WorkCard;
  people: WorkPerson[];
  desktop: boolean;
  onPickOwner: () => void;
  onUpdate: (patch: { due_date?: string | null; priority?: Priority | null; owner_id?: string | null }) => void;
  /** The date window, the same as Projects' (time, Duration, Reminder, Constant reminder, Repeat). */
  onDate: (v: ReturnType<typeof dateValueOf>) => void;
  onMove: (status: WorkStatus) => void;
}) {
  const [picking, setPicking] = useState(false);
  const due = card.due_date;
  const days = due ? daysFromToday(due) : 0;
  // Red only ever means overdue. A Done card is never overdue.
  const overdue = !!due && days < 0 && card.status !== "done";
  const when = !due
    ? null
    : overdue
      ? `${-days}d late`
      : days === 0
        ? "Today"
        : days === 1
          ? "Tomorrow"
          : `in ${days} days`;
  const owner = people.find((p) => p.id === card.owner_id);
  // What the date window set besides the day: the time or span, the reminder and the repeat.
  const dv = dateValueOf(card);
  const extras = [
    dv.mode === "duration" && dv.startDate ? `from ${shortDate(dv.startDate)}${dv.startTime ? ` ${dv.startTime}` : ""}` : null,
    dv.time,
    dv.remind ? `⏰ ${remindLabel(dv.remind)}` : null,
    dv.repeat ? `↻ ${repeatLabel(dv.repeat)}` : null,
  ].filter(Boolean);

  return (
    <section
      aria-label="Card details"
      className={`bg-surface/30 border border-line-soft rounded-2xl px-3 py-1.5 ${overdue ? "outline-[1.5px] outline-err/70 outline-solid" : ""}`}
    >
      {/* Due */}
      <div className="flex min-h-14 items-center gap-2">
        <CalendarIcon className={`mx-1 ${overdue ? "text-err" : "text-muted"}`} />
        <button
          type="button"
          aria-label={due ? `Due ${shortDate(due)}. Change the date` : "Add a due date"}
          aria-expanded={picking}
          onClick={() => setPicking((p) => !p)}
          className="flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left"
        >
          {due ? (
            <>
              <span className={`text-[17px] leading-tight font-semibold ${overdue ? "text-err" : ""}`}>
                {shortDate(due)}
              </span>
              {(when || extras.length > 0) && (
                <span className={`text-[12px] font-semibold ${overdue ? "text-err" : "text-muted"}`}>{[when, ...extras].filter(Boolean).join(" · ")}</span>
              )}
            </>
          ) : (
            <span className="text-[16px] font-semibold text-muted">Add a date</span>
          )}
        </button>
        {due && (
          <div className="flex gap-1.5">
            <GlassButton label="One day earlier" onClick={() => onUpdate({ due_date: addDays(due, -1) })}>
              <ChevronLeft className="size-[18px]" />
            </GlassButton>
            <GlassButton label="One day later" onClick={() => onUpdate({ due_date: addDays(due, 1) })}>
              <ChevronRight className="size-[18px]" />
            </GlassButton>
            <GlassButton label="Clear the due date" onClick={() => onDate(EMPTY_DATE)}>
              <XIcon className="size-4" />
            </GlassButton>
          </div>
        )}
      </div>
      {picking && (
        <DatePicker
          value={dv}
          onClose={() => setPicking(false)}
          onOK={(v) => {
            onDate(v);
            setPicking(false);
          }}
        />
      )}

      {/* Owner: a wrapping track of pills on a computer, one pill that opens a picker on a phone */}
      <div className="flex min-h-14 items-center gap-2 border-t border-line-soft py-1.5">
        <UserIcon className="mx-1 shrink-0 text-muted" />
        {desktop ? (
          <div role="group" aria-label="Owner" className="bg-well border border-line-soft flex min-w-0 flex-1 flex-wrap gap-0.5 rounded-2xl p-[3px]">
            {people.map((p) => {
              const active = p.id === card.owner_id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  // Tapping the chosen owner again clears it.
                  onClick={() => onUpdate({ owner_id: active ? null : p.id })}
                  className={`flex min-h-9 items-center gap-1.5 rounded-pill pr-3 pl-1 text-[13.5px] font-semibold whitespace-nowrap ${
                    active ? "bg-accent hover:bg-accent-hover text-accent-ink" : "text-ink/80 hover:text-ink"
                  }`}
                >
                  <OwnerAvatar person={p} className="size-6 text-[9px]" />
                  {p.name}
                </button>
              );
            })}
          </div>
        ) : (
          <button
            type="button"
            aria-label={`Owner: ${owner?.name ?? "none"}. Change`}
            onClick={onPickOwner}
            className="bg-surface/50 border border-line-soft flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-3 text-[15px] font-semibold"
          >
            {owner && <OwnerAvatar person={owner} className="size-6 text-[9px]" />}
            <span className="min-w-0 flex-1 truncate text-left">{owner?.name ?? "No owner"}</span>
            <ChevronDown className="size-4 text-muted" />
          </button>
        )}
      </div>

      {/* Priority */}
      <div className="flex min-h-14 items-center gap-2 border-t border-line-soft">
        <FlagIcon className="mx-1 text-muted" />
        <ChoiceTrack<Priority | "none">
          label="Priority"
          value={card.priority ?? "none"}
          onChange={(p) => onUpdate({ priority: p === "none" ? null : p })}
          options={PRIORITY_CHOICES.map((o) =>
            // Orange means High (red is only for overdue).
            o.value === "high" ? { ...o, label: <span className={card.priority === "high" ? "" : "text-peach"}>↑ High</span> } : o,
          )}
        />
      </div>

      {/* Column */}
      <div className="border-t border-line-soft pt-1 pb-1.5">
        <WorkColumnDots status={card.status} onMove={onMove} />
      </div>
    </section>
  );
}

/** Named https links to files that stay in the work OneDrive, Teams, Excel, and so on. */
function LinksSection({ cardId }: { cardId: string }) {
  const { links, actions } = useWorkBoard();
  const mine = links.filter((l) => l.card_id === cardId);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  function reset() {
    setAdding(false);
    setName("");
    setUrl("");
    setError("");
  }

  function save() {
    if (!name.trim()) return setError("Give the link a name.");
    if (!isHttpsUrl(url)) return setError("Paste a link that starts with https://");
    actions.addLink(cardId, name, url);
    reset();
  }

  return (
    <section aria-label="Links">
      <SectionLabel count={mine.length || undefined}>Links</SectionLabel>
      <div className="bg-surface/30 border border-line-soft rounded-2xl px-3 py-2">
        {mine.length === 0 && !adding && (
          <p className="px-1 py-2 text-[14px] text-muted">No links yet. Files stay in your work OneDrive.</p>
        )}
        <ul>
          {mine.map((l) => {
            const kind = linkKind(l.url);
            return (
              <li key={l.id} className="flex min-h-14 items-center gap-3 border-b border-line-soft last:border-b-0">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-line text-[11px] font-semibold text-ink/80">
                  {kind.tag}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{l.name}</span>
                  <span className="block truncate text-[12.5px] text-muted">{kind.where}</span>
                </span>
                <a
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-surface/50 border border-line-soft flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-4 text-[14px] font-semibold text-ink"
                >
                  <ExternalIcon className="size-4 text-accent" /> Open
                </a>
                <button
                  type="button"
                  aria-label={`Remove the link ${l.name}`}
                  onClick={() => {
                    if (confirm(`Remove the link "${l.name}"? The file itself isn't touched.`)) actions.deleteLink(l.id);
                  }}
                  className="bg-surface/50 border border-line-soft flex size-11 shrink-0 items-center justify-center rounded-md text-err"
                >
                  <TrashIcon className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
        {adding ? (
          <form
            className="flex flex-col gap-2 pt-2 pb-1"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name (like Install checklist)"
              aria-label="Link name"
              className="bg-field border border-line w-full rounded-lg px-4 py-3 text-base outline-none"
            />
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://"
              aria-label="Link address"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              className="bg-field border border-line w-full rounded-lg px-4 py-3 text-base outline-none"
            />
            {error && <p className="px-1 text-[13.5px] font-semibold text-err">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={reset} className="bg-surface/50 border border-line-soft h-11 rounded-md px-5 font-semibold">
                Cancel
              </button>
              <button type="submit" className="bg-accent hover:bg-accent-hover text-accent-ink h-11 rounded-md px-5 font-semibold">
                Add link
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="bg-accent hover:bg-accent-hover text-accent-ink mt-2 mb-1 flex min-h-11 w-fit items-center gap-2 rounded-md px-5 text-[15px] font-semibold [&>svg]:size-4"
          >
            <PlusIcon /> Add link
          </button>
        )}
      </div>
      {mine.length > 0 && <p className="mt-2 px-1 text-[12.5px] text-muted">The files stay in your work OneDrive.</p>}
    </section>
  );
}

/** A quiet log of what happened to the card, newest first. */
function WorkHistory({ cardId, shown }: { cardId: string; shown: number }) {
  const rows = useWorkActivity(cardId);
  const [all, setAll] = useState(false);
  const visible = all ? rows : rows.slice(0, shown);
  return (
    <section aria-label="History">
      <SectionLabel>History</SectionLabel>
      <div className="bg-surface/30 border border-line-soft rounded-2xl px-4 py-2">
        {rows.length === 0 && <p className="py-2 text-[14px] text-muted">Nothing yet.</p>}
        <ul>
          {visible.map((a) => (
            <li key={a.id} className="flex items-start gap-2.5 border-b border-line-soft py-2.5 last:border-b-0">
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-muted" />
              <span className="min-w-0 flex-1 text-[14.5px] leading-snug">
                <span className="font-semibold">You</span> {workActivityLine(a)}
              </span>
              <span className="shrink-0 text-[12px] text-muted">{historyTimestamp(a.updated_at)}</span>
            </li>
          ))}
        </ul>
        {rows.length > shown && (
          <button
            type="button"
            onClick={() => setAll((v) => !v)}
            className="flex min-h-11 items-center px-1 text-[14px] font-semibold text-accent"
          >
            {all ? "Show less" : `Show ${rows.length - shown} more`}
          </button>
        )}
      </div>
    </section>
  );
}
