"use client";

// An open project card. A sheet over the board on a phone, with
// one section at a time picked from the bottom tab bar; a two-column window on a
// computer (main column on the left, a 380px side column on the right).

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useProjectsLayout } from "@/lib/projects-view";
import { AreaIcon } from "@/components/area-icon";
import { FormattedNotes } from "@/components/formatted-notes";
import { projectsHref } from "@/components/back-link";
import { CardHistory } from "@/components/card-history";
import { Checklist, CountBadge } from "@/components/card/checklist";
import { CompactPanel } from "@/components/card/compact-panel";
import { ShoppingSection } from "@/components/card/shopping";
import { ExpensesSection } from "@/components/card/expenses";
import { RepeatIcon, RepeatSheet, repeatLabel } from "@/components/card/repeat";
import { FilesSection } from "@/components/card/files";
import { LinkedSection, LinkSheet, type LinkKind } from "@/components/card/linked";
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
import { FolderSheet } from "@/components/folder-sheet";
import {
  ArchiveIcon,
  CameraIcon,
  CartIcon,
  ChecklistIcon,
  ChevronDown,
  ChevronRight,
  ClockIcon,
  DocIcon,
  DriveIcon,
  FolderIcon,
  LinkIcon,
  NoteIcon,
  PaperclipIcon,
  RestoreIcon,
  TrashIcon,
} from "@/components/icons";
import { useUndoToast } from "@/components/undo-toast";
import { LockGlyph } from "@/components/project/private-mark";
import { checklistFor, shoppingFor, attachmentsFor, photosFor, stepsFor, subtasksFor, useStore } from "@/lib/store";
import { byPriorityThenPosition, statusLabel, type Card, type Status } from "@/lib/types";

type Section = "steps" | "shopping" | "notes" | "files" | "linked" | "history";

export default function CardPage() {
  // In the Lists layout the project is its own page, drawn by layout.tsx.
  if (useProjectsLayout() !== "board") return null;
  return <BoardCard />;
}

function BoardCard() {
  const { cardId } = useParams<{ cardId: string }>();
  const router = useRouter();
  const desktop = useIsDesktop();
  const { cards, loading } = useStore();
  const card = cards.find((c) => c.id === cardId);
  const close = () => router.push(projectsHref());

  if (!card) {
    return (
      <CardWindow label="Card" onClose={close}>
        <div className="flex items-center px-4 pt-2 lg:px-7 lg:pt-5">
          <GlassButton label="Close" onClick={close}>
            <ChevronDown />
          </GlassButton>
        </div>
        <p className="mt-10 text-center text-muted">{loading ? "Loading…" : "This card was deleted."}</p>
      </CardWindow>
    );
  }
  return <OpenCard key={card.id} card={card} desktop={desktop} onClose={close} />;
}

function OpenCard({ card, desktop, onClose }: { card: Card; desktop: boolean; onClose: () => void }) {
  const { cards, folders, items, photos, attachments, shopping, shoppingReady, expensesReady, privateReady, mine, actions } = useStore();
  const [section, setSection] = useState<Section>("steps");
  const [sheet, setSheet] = useState<"folder" | LinkKind | null>(null);
  const [repeatOpen, setRepeatOpen] = useState(false);
  const [toast, showToast] = useUndoToast(
    "bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5.5rem)] lg:bottom-8",
    "z-[60]",
  );

  const steps = stepsFor(items, card.id);
  const stepsLeft = steps.filter((s) => !s.done).length;
  const shoppingLeft = shoppingFor(shopping, card.id).filter((i) => !i.bought).length;
  const fileCount =
    photosFor(photos, { card_id: card.id }).length + attachmentsFor(attachments, { card_id: card.id }).length;
  const folder = folders.find((f) => f.id === card.folder_id);
  const update = (patch: Parameters<typeof actions.updateCard>[1]) => actions.updateCard(card.id, patch);
  const isDone = card.status === "done";

  // Checking the card moves it to Done; unchecking a Done card moves it to Up Next. Undo
  // puts it back exactly where it was.
  function toggleDone() {
    const from: Status = card.status;
    const column = cards.filter((c) => c.status === from && !c.archived_at).sort(byPriorityThenPosition);
    const after = column[column.findIndex((c) => c.id === card.id) + 1]?.id ?? null;
    const to: Status = isDone ? "todo" : "done";
    actions.moveCard(card.id, to);
    showToast(`Moved to ${statusLabel(to)}`, () => actions.moveCard(card.id, from, after));
  }

  const top = (
    <>
      <div className="flex items-center justify-between gap-2 pt-1 lg:pt-0">
        <GlassButton label="Close" onClick={onClose}>
          <ChevronDown />
        </GlassButton>
        <button
          type="button"
          aria-label={`Area: ${folder?.name ?? "none"}. Change`}
          onClick={() => setSheet("folder")}
          className="bg-surface/50 border border-line-soft flex min-h-11 max-w-[55%] items-center gap-1.5 rounded-md px-4 text-[15px] font-semibold text-ink"
        >
          {folder ? (
            <AreaIcon folder={folder} size={18} className="text-accent" />
          ) : (
            <FolderIcon className="size-[18px] text-accent" />
          )}
          <span className="truncate">{folder?.name ?? "No Area"}</span>
          <ChevronDown className="size-4 text-muted" />
        </button>
        <MoreMenu
          items={[
            {
              label: card.obsidian_url ? "Change Obsidian link" : "Add Obsidian link",
              icon: <DocIcon />,
              onClick: () => setSheet("obsidian"),
            },
            {
              label: card.drive_url ? "Change Drive link" : "Add Drive link",
              icon: <DriveIcon />,
              onClick: () => setSheet("drive"),
            },
            ...("repeat_count" in card
              ? [
                  {
                    label: card.repeat_count ? "Change repeat" : "Repeat…",
                    icon: <RepeatIcon />,
                    onClick: () => setRepeatOpen(true),
                  },
                ]
              : []),
            // Private (the private_projects migration): only the person who turns it on sees it.
            ...(privateReady && (card.private_to || mine.user_id)
              ? [
                  {
                    label: card.private_to ? "Share again" : "Make private",
                    icon: <LockGlyph className="size-[18px]" />,
                    onClick: () => {
                      const was = card.private_to ?? null;
                      const next = was ? null : mine.user_id;
                      actions.updateCard(card.id, { private_to: next });
                      showToast(next ? "Private: only you see this now" : "Shared again", () => actions.updateCard(card.id, { private_to: was }));
                    },
                  },
                ]
              : []),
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
                if (!confirm(`Delete "${card.title}"? Its steps, photos, and files go too. This can't be undone.`))
                  return;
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
          {card.repeat_count && card.repeat_unit && (
            <button
              type="button"
              onClick={() => setRepeatOpen(true)}
              className="mt-1 flex items-center gap-1.5 text-[14px] font-semibold text-accent"
            >
              <RepeatIcon className="size-4" /> {repeatLabel(card.repeat_count, card.repeat_unit)}
            </button>
          )}
        </div>
        <div className="pt-1.5">
          <DoneCircle
            done={isDone}
            label={isDone ? "Move back to Up Next" : "Mark done"}
            onToggle={toggleDone}
          />
        </div>
      </div>
    </>
  );

  const checklist = (
    <Checklist
      heading="Checklist"
      items={expensesReady ? checklistFor(items, card.id) : steps}
      isHeading={(i) => !!i.is_heading}
      onAddHeading={expensesReady ? (title) => actions.createItem(card.id, null, title, true) : undefined}
      onRenameHeading={(h, title) => actions.updateItem(h.id, { title })}
      onDeleteHeading={(h) => actions.deleteItem(h.id)}
      column="steps"
      addLabel="Add step"
      addPlaceholder="Step name"
      onAdd={(title) => actions.createItem(card.id, null, title)}
      onToggle={(s) => actions.updateItem(s.id, { done: !s.done })}
      onMove={actions.moveItem}
      fold={!desktop}
      trailing={(step) => {
        const subs = subtasksFor(items, step.id);
        const stepPhotos = [step, ...subs].reduce((n, i) => n + photosFor(photos, { item_id: i.id }).length, 0);
        return (
          <>
            {stepPhotos > 0 && (
              <CountBadge>
                <CameraIcon className="-mt-px inline size-3" /> {stepPhotos}
              </CountBadge>
            )}
            {subs.length > 0 && (
              <CountBadge>
                {subs.filter((s) => s.done).length} of {subs.length}
              </CountBadge>
            )}
            {/* Only the arrow opens a step's details. */}
            <Link
              href={`/projects/${card.id}/steps/${step.id}`}
              aria-label={`Open ${step.title}`}
              className="-mr-1 flex size-11 shrink-0 items-center justify-center"
            >
              <ChevronRight className="size-5 text-muted" />
            </Link>
          </>
        );
      }}
    />
  );

  const shoppingSection = shoppingReady ? <ShoppingSection cardId={card.id} /> : null;
  const expensesSection = expensesReady ? <ExpensesSection card={card} /> : null;

  const notes = (
    <section aria-label="Notes">
      <SectionLabel>Notes</SectionLabel>
      <div className="bg-surface/30 border border-line-soft rounded-2xl px-4 py-3">
        <FormattedNotes
          ariaLabel="Notes"
          value={card.notes}
          placeholder="Add notes"
          onSave={(notes) => update({ notes })}
          className="min-h-16 text-[16px] leading-relaxed"
        />
      </div>
    </section>
  );

  const files = <FilesSection owner={{ card_id: card.id }} thumb={desktop ? 88 : 72} />;
  const linked = <LinkedSection card={card} onLink={setSheet} />;
  const history = <CardHistory card={card} shown={desktop ? 5 : 3} />;
  const panel = <CompactPanel card={card} />;

  return (
    <CardWindow label={card.title} onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-32 lg:px-7 lg:pt-5 lg:pb-8">
        {desktop ? (
          <div className="grid grid-cols-[minmax(0,1fr)_380px] gap-7">
            <div className="min-w-0">
              {top}
              {checklist}
              {shoppingSection}
              {notes}
              {files}
            </div>
            <div className="min-w-0">
              {panel}
              {expensesSection}
              {linked}
              {history}
            </div>
          </div>
        ) : (
          <>
            {top}
            <div className="mt-4">{panel}</div>
            <div className="tab-panel">{{ steps: checklist, shopping: <>{shoppingSection}{expensesSection}</>, notes, files, linked, history }[section]}</div>
          </>
        )}
      </div>

      {!desktop && (
        <TabBar<Section>
          value={section}
          onChange={setSection}
          tabs={[
            { value: "steps", label: "Steps", icon: <ChecklistIcon />, badge: stepsLeft },
            ...(shoppingReady || expensesReady
              ? [{ value: "shopping" as const, label: expensesReady ? "Money" : "Shop", icon: <CartIcon />, badge: shoppingLeft }]
              : []),
            { value: "notes", label: "Notes", icon: <NoteIcon /> },
            { value: "files", label: "Files", icon: <PaperclipIcon />, badge: fileCount },
            { value: "linked", label: "Linked", icon: <LinkIcon /> },
            { value: "history", label: "History", icon: <ClockIcon /> },
          ]}
        />
      )}
      {toast}

      {sheet === "folder" && (
        <FolderSheet value={card.folder_id} onClose={() => setSheet(null)} onSave={(folder_id) => update({ folder_id })} />
      )}
      {repeatOpen && (
        <RepeatSheet
          count={card.repeat_count ?? null}
          unit={card.repeat_unit ?? null}
          onClose={() => setRepeatOpen(false)}
          onSave={(repeat_count, repeat_unit) => update({ repeat_count, repeat_unit })}
        />
      )}
      {(sheet === "obsidian" || sheet === "drive") && (
        <LinkSheet kind={sheet} card={card} onClose={() => setSheet(null)} onSave={update} />
      )}
    </CardWindow>
  );
}
