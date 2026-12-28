"use client";

// The open card on one of your own boards: the Work card's open card
// look, without Areas, owners or History. A full-screen sheet on a phone with one section at
// a time (Steps / Notes / Links), a two-column window on a computer.

import { useState } from "react";
import { AutoTextarea } from "@/components/auto-textarea";
import { Checklist, CountBadge } from "@/components/card/checklist";
import { MiniCalendar } from "@/components/card/compact-panel";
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
  CalendarIcon,
  ChecklistIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalIcon,
  FlagIcon,
  LinkIcon,
  NoteIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { useUndoToast } from "@/components/undo-toast";
import { ChoiceTrack, PRIORITY_CHOICES } from "@/components/choice-track";
import { WorkColumnDots } from "@/components/work/work-bits";
import { addDays, daysFromToday, shortDate } from "@/lib/dates";
import type { Priority } from "@/lib/types";
import {
  boardStepsOf as stepsOf,
  boardSubtasksOf as subtasksOf,
  byBoardPriorityThenPosition,
  useBoards,
  type BoardCard,
  type BoardItem,
  type BoardStatus,
  type UserBoard,
} from "@/lib/boards";
import { isHttpsUrl, linkKind, workColor, workStatusLabel } from "@/lib/work-board";

type Section = "steps" | "notes" | "links";

export function BoardCardWindow({ card, board, onClose }: { card: BoardCard; board: UserBoard; onClose: () => void }) {
  const desktop = useIsDesktop();
  const { cards, items, links, actions } = useBoards();
  const [section, setSection] = useState<Section>("steps");
  const [subFor, setSubFor] = useState<string | null>(null);
  const [toast, showToast] = useUndoToast(
    "bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5.5rem)] lg:bottom-8",
    "z-[60]",
  );

  const steps = stepsOf(items, card.id);
  const stepsLeft = steps.filter((s) => !s.done).length;
  const cardLinks = links.filter((l) => l.card_id === card.id);
  const update = (patch: Parameters<typeof actions.updateCard>[1]) => actions.updateCard(card.id, patch);
  const isDone = card.status === "done";
  const subStep = subFor ? steps.find((s) => s.id === subFor) : undefined;

  // Checking the card moves it to Done; unchecking a Done card moves it to Up Next. Undo
  // puts it back exactly where it was.
  function toggleDone() {
    const from = card.status;
    const column = cards
      .filter((c) => c.board_id === card.board_id && c.status === from && !c.archived_at)
      .sort(byBoardPriorityThenPosition);
    const after = column[column.findIndex((c) => c.id === card.id) + 1]?.id ?? null;
    const to: BoardStatus = isDone ? "todo" : "done";
    actions.moveCard(card.id, to);
    showToast(`Moved to ${workStatusLabel(to)}`, () => actions.moveCard(card.id, from, after));
  }

  const top = (
    <>
      <div className="flex items-center justify-between gap-2 pt-1 lg:pt-0">
        <GlassButton label="Close" onClick={onClose}>
          <ChevronDown />
        </GlassButton>
        <span className="bg-surface/50 border border-line-soft flex min-h-11 max-w-[60%] items-center gap-2 rounded-md px-4 text-[15px] font-semibold">
          <span style={{ background: workColor(board.color) }} className="size-2.5 shrink-0 rounded-pill" />
          <span className="truncate">{board.name}</span>
        </span>
        <MoreMenu
          items={[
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
          placeholder="Anything worth remembering."
          onSave={(notes) => update({ notes })}
          className="min-h-16 text-[16px] leading-relaxed"
        />
      </div>
    </section>
  );

  const linksSection = <LinksSection cardId={card.id} />;
  const panel = (
    <CompactPanel card={card} onUpdate={update} onMove={(status) => actions.moveCard(card.id, status)} />
  );

  return (
    <CardWindow label={card.title} onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-32 lg:px-7 lg:pt-5 lg:pb-8">
        {desktop ? (
          <div className="grid grid-cols-[minmax(0,1fr)_380px] gap-7">
            <div className="min-w-0">
              {top}
              {checklist}
              {notes}
            </div>
            <div className="min-w-0">
              {panel}
              {linksSection}
            </div>
          </div>
        ) : (
          <>
            {top}
            <div className="mt-4">{panel}</div>
            <div className="tab-panel">{{ steps: checklist, notes, links: linksSection }[section]}</div>
          </>
        )}
      </div>

      {!desktop && (
        <TabBar<Section>
          value={section}
          onChange={setSection}
          tabs={[
            { value: "steps", label: "Steps", icon: <ChecklistIcon />, badge: stepsLeft },
            { value: "notes", label: "Notes", icon: <NoteIcon /> },
            { value: "links", label: "Links", icon: <LinkIcon />, badge: cardLinks.length },
          ]}
        />
      )}
      {toast}

      {subStep && (
        <Sheet open title={subStep.title} onClose={() => setSubFor(null)}>
          <SubtaskList step={subStep} />
        </Sheet>
      )}
    </CardWindow>
  );
}

/** A step's sub-tasks, in a sheet opened from the step's arrow. */
function SubtaskList({ step }: { step: BoardItem }) {
  const { items, actions } = useBoards();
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

/** Due date, priority, and the column dots. */
function CompactPanel({
  card,
  onUpdate,
  onMove,
}: {
  card: BoardCard;
  onUpdate: (patch: { due_date?: string | null; priority?: Priority | null }) => void;
  onMove: (status: BoardStatus) => void;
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
              {when && <span className={`text-[12px] font-semibold ${overdue ? "text-err" : "text-muted"}`}>{when}</span>}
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
            <GlassButton label="Clear the due date" onClick={() => onUpdate({ due_date: null })}>
              <XIcon className="size-4" />
            </GlassButton>
          </div>
        )}
      </div>
      {picking && (
        <MiniCalendar
          value={due}
          onPick={(iso) => {
            onUpdate({ due_date: iso });
            setPicking(false);
          }}
        />
      )}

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

/** Named https links. */
function LinksSection({ cardId }: { cardId: string }) {
  const { links, actions } = useBoards();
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
        {mine.length === 0 && !adding && <p className="px-1 py-2 text-[14px] text-muted">No links yet.</p>}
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
                    if (confirm(`Remove the link "${l.name}"?`)) actions.deleteLink(l.id);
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
              placeholder="Name"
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
    </section>
  );
}
