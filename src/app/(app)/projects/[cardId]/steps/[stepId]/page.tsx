"use client";

// In the Lists layout a step is its own Tagged 3 page (StepPage, design/Sub-task Page).
// In the Board layout: a step's details, in the same window as the open card: a sheet
// over the board on a phone with Sub-tasks / Details / Files tabs, and a two-column
// window on a computer with the card's other steps and the photos on the right.

import Link from "next/link";
import { useProjectsLayout } from "@/lib/projects-view";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AreaIcon } from "@/components/area-icon";
import { AutoTextarea } from "@/components/auto-textarea";
import { projectsHref } from "@/components/back-link";
import { Checklist, CountBadge } from "@/components/card/checklist";
import { FilesSection } from "@/components/card/files";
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
  CameraIcon,
  CheckIcon,
  ChecklistIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  NoteIcon,
  PaperclipIcon,
  TrashIcon,
} from "@/components/icons";
import { AddPhotoButton, PhotoGrid } from "@/components/photos";
import { StepWhenSheet, StepWhenTag } from "@/components/project/when";
import { StepPage as ListsStepPage } from "@/components/project/step-page";
import { Frame } from "@/components/project/project-page";
import { BackPill as IosBackPill } from "@/components/ios";
import { useUndoToast } from "@/components/undo-toast";
import { attachmentsFor, photosFor, stepsFor, subtasksFor, useStore } from "@/lib/store";
import type { Card, Folder, Item } from "@/lib/types";

type Section = "subtasks" | "details" | "files";

export default function StepPage() {
  const { cardId, stepId } = useParams<{ cardId: string; stepId: string }>();
  const router = useRouter();
  const desktop = useIsDesktop();
  const { cards, items, loading } = useStore();
  const card = cards.find((c) => c.id === cardId);
  // Only a step (not a sub-task) of the card in the address.
  const step = items.find((i) => i.id === stepId && i.card_id === cardId && !i.parent_id);
  // In the Lists layout a step sits on its project's page, so closing goes back there.
  const lists = useProjectsLayout() !== "board";
  const close = () => router.push(lists && card ? `/projects/${cardId}` : projectsHref());

  // Lists layout: the step is its own full page in the Tagged 3 look.
  if (lists) {
    if (card && step) return <ListsStepPage key={step.id} card={card} step={step} />;
    return (
      <Frame>
        <div className="flex h-11 items-center">
          <IosBackPill href={card ? `/projects/${cardId}` : projectsHref()} label={card ? card.title : "Projects"} keep />
        </div>
        <p className="mt-10 text-center text-muted">{loading ? "Loading…" : "This step was deleted."}</p>
      </Frame>
    );
  }

  if (!card || !step) {
    return (
      <CardWindow label="Step" onClose={close}>
        <div className="flex items-center px-4 pt-2 lg:px-7 lg:pt-5">
          <GlassButton label="Back to the card" onClick={() => router.push(card ? `/projects/${cardId}` : projectsHref())}>
            <ChevronLeft />
          </GlassButton>
        </div>
        <p className="mt-10 text-center text-muted">{loading ? "Loading…" : "This step was deleted."}</p>
      </CardWindow>
    );
  }
  return <OpenStep key={step.id} card={card} step={step} desktop={desktop} onClose={close} />;
}

function OpenStep({
  card,
  step,
  desktop,
  onClose,
}: {
  card: Card;
  step: Item;
  desktop: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { folders, items, photos, attachments, actions } = useStore();
  const [section, setSection] = useState<Section>("subtasks");
  const [openSub, setOpenSub] = useState<string | null>(null);
  // Swipe a sub-task right to give it a When day, so it shows in Today (step_when).
  const [whenSub, setWhenSub] = useState<Item | null>(null);
  const [toast, showToast] = useUndoToast("bottom-[calc(max(1.5rem,env(safe-area-inset-bottom))+4.75rem)] lg:bottom-8", "z-[60]");

  const cardHref = `/projects/${card.id}`;
  const stepHref = (id: string) => `/projects/${card.id}/steps/${id}`;
  const steps = stepsFor(items, card.id);
  const index = steps.findIndex((s) => s.id === step.id);
  const prev = steps[index - 1];
  const next = steps[index + 1];
  const subs = subtasksFor(items, step.id);
  const subsLeft = subs.filter((s) => !s.done).length;
  const fileCount =
    photosFor(photos, { item_id: step.id }).length + attachmentsFor(attachments, { item_id: step.id }).length;
  const folder = folders.find((f) => f.id === card.folder_id);

  const top = (
    <>
      <div className="flex items-center justify-between gap-3 pt-1 lg:pt-0">
        <BackPill card={card} folder={folder} href={cardHref} />
        <MoreMenu
          items={[
            {
              label: "Delete step",
              icon: <TrashIcon />,
              danger: true,
              onClick: () => {
                if (!confirm(`Delete "${step.title}" and its sub-tasks, photos, and files?`)) return;
                actions.deleteItem(step.id);
                router.push(cardHref);
              },
            },
          ]}
        />
      </div>

      <p className="mt-5 px-0.5 text-[12px] font-semibold tracking-[0.08em] text-muted uppercase">
        Checklist step · {index + 1} of {steps.length}
      </p>
      <div className="mt-1 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <TitleField
            label="Step name"
            value={step.title}
            done={step.done}
            onSave={(title) => actions.updateItem(step.id, { title })}
          />
        </div>
        <div className="pt-1.5">
          <DoneCircle
            done={step.done}
            label={step.done ? "Uncheck this step" : "Check off this step"}
            onToggle={() => actions.updateItem(step.id, { done: !step.done })}
          />
        </div>
      </div>

      {/* One dot per step in the card, with arrows to the step before and after. */}
      <nav aria-label="Steps in this card" className="bg-surface/30 border border-line-soft mt-4 flex items-center gap-1.5 rounded-2xl p-2">
        <Link
          href={cardHref}
          aria-label="All steps (the whole card)"
          className="flex size-11 shrink-0 items-center justify-center text-muted"
        >
          <ChecklistIcon />
        </Link>
        <GlassButton label="Previous step" disabled={!prev} onClick={() => prev && router.replace(stepHref(prev.id))}>
          <ChevronLeft className="size-[18px]" />
        </GlassButton>
        <StepDots steps={steps} current={index} />
        <GlassButton label="Next step" disabled={!next} onClick={() => next && router.replace(stepHref(next.id))}>
          <ChevronRight className="size-[18px]" />
        </GlassButton>
      </nav>
    </>
  );

  const subtasks = (
    <Checklist
      heading="Sub-tasks"
      items={subs}
      column="subtasks"
      addLabel="Add sub-task"
      addPlaceholder="Sub-task name"
      onAdd={(title) => actions.createItem(card.id, step.id, title)}
      onToggle={(s) => actions.updateItem(s.id, { done: !s.done })}
      onMove={actions.moveItem}
      fold={!desktop}
      onSwipeWhen={items.some((i) => "when_on" in i) ? setWhenSub : undefined}
      trailing={(sub) => {
        const count = photosFor(photos, { item_id: sub.id }).length;
        const open = openSub === sub.id;
        return (
          <>
            {sub.when_on && !sub.done && <StepWhenTag iso={sub.when_on} />}
            {count > 0 && (
              <CountBadge>
                <CameraIcon className="-mt-px inline size-3" /> {count}
              </CountBadge>
            )}
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${open ? "Close" : "Open"} ${sub.title}`}
              onClick={() => setOpenSub(open ? null : sub.id)}
              className="-mr-1 flex size-11 shrink-0 items-center justify-center"
            >
              {open ? <ChevronUp className="size-5 text-muted" /> : <ChevronDown className="size-5 text-muted" />}
            </button>
          </>
        );
      }}
      below={(sub) => openSub === sub.id && <SubtaskDetails sub={sub} />}
    />
  );

  const details = (
    <section aria-label="Details">
      <SectionLabel>Details</SectionLabel>
      <div className="bg-surface/30 border border-line-soft rounded-2xl px-4 py-3">
        <AutoTextarea
          ariaLabel="Details"
          value={step.details}
          placeholder="Measurements, materials, how-to…"
          onSave={(details) => actions.updateItem(step.id, { details })}
          className="min-h-16 text-[16px] leading-relaxed"
        />
      </div>
    </section>
  );

  const files = <FilesSection owner={{ item_id: step.id }} thumb={desktop ? 88 : 72} />;

  return (
    <CardWindow label={step.title} onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-32 lg:px-7 lg:pt-5 lg:pb-8">
        {desktop ? (
          <div className="grid grid-cols-[minmax(0,1fr)_380px] gap-7">
            <div className="min-w-0">
              {top}
              {subtasks}
              {details}
            </div>
            <div className="min-w-0">
              <StepsList card={card} steps={steps} current={step.id} />
              {files}
              <Link
                href={cardHref}
                className="bg-surface/50 border border-line-soft mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-md pr-5 pl-3.5 text-[15px] font-semibold text-ink"
              >
                <ChevronLeft className="size-[18px]" /> Whole card
              </Link>
            </div>
          </div>
        ) : (
          <>
            {top}
            <div className="tab-panel">{{ subtasks, details, files }[section]}</div>
          </>
        )}
      </div>

      {!desktop && (
        <TabBar<Section>
          value={section}
          onChange={setSection}
          tabs={[
            { value: "subtasks", label: "Sub-tasks", icon: <ChecklistIcon />, badge: subsLeft },
            { value: "details", label: "Details", icon: <NoteIcon /> },
            { value: "files", label: "Files", icon: <PaperclipIcon />, badge: fileCount },
          ]}
        />
      )}
      {whenSub && <StepWhenSheet item={whenSub} onClose={() => setWhenSub(null)} onDone={showToast} />}
      {toast}
    </CardWindow>
  );
}

/** The big back pill: "🏠 HOUSE · CARD" over the card's name. */
function BackPill({ card, folder, href }: { card: Card; folder: Folder | undefined; href: string }) {
  return (
    <Link
      href={href}
      aria-label={`Back to ${card.title}`}
      className="bg-surface/50 border border-line-soft flex min-h-13 min-w-0 items-center gap-2.5 rounded-md py-1.5 pr-5 pl-1.5"
    >
      <span className="bg-accent hover:bg-accent-hover text-accent-ink flex size-9 shrink-0 items-center justify-center rounded-md">
        <ChevronLeft className="size-[18px]" />
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-1 text-[10px] font-semibold tracking-[0.08em] text-muted uppercase">
          {folder && <AreaIcon folder={folder} size={14} />}
          <span className="truncate">{folder ? `${folder.name} · Card` : "Card"}</span>
        </span>
        <span className="block truncate text-[14px] font-semibold text-ink capitalize">{card.title}</span>
      </span>
    </Link>
  );
}

/** Done steps are green, this one is a lens dot, the rest are grey, joined by a line. */
function StepDots({ steps, current }: { steps: Item[]; current: number }) {
  const last = Math.max(steps.length - 1, 1);
  return (
    <div className="relative flex h-11 min-w-0 flex-1 items-center justify-between px-3" aria-hidden>
      <span className="absolute inset-x-3 top-1/2 h-[3px] -translate-y-1/2 rounded-pill bg-ink/15" />
      <span
        className="absolute top-1/2 left-3 h-[3px] -translate-y-1/2 rounded-pill bg-accent"
        style={{ width: `calc((100% - 1.5rem) * ${current / last})` }}
      />
      {steps.map((s, i) =>
        i === current ? (
          <span key={s.id} className="bg-accent hover:bg-accent-hover text-accent-ink relative size-[26px] shrink-0 rounded-md" />
        ) : s.done ? (
          <span
            key={s.id}
            className="relative flex size-4 shrink-0 items-center justify-center rounded-pill bg-ok text-accent-ink"
          >
            <CheckIcon className="size-2.5" />
          </span>
        ) : (
          <span key={s.id} className="relative size-2.5 shrink-0 rounded-pill bg-ink/25" />
        ),
      )}
    </div>
  );
}

/** Computer only: every step in the card; click one to switch to it. */
function StepsList({ card, steps, current }: { card: Card; steps: Item[]; current: string }) {
  const { items } = useStore();
  return (
    <section aria-label="Steps in this card">
      <SectionLabel className="mt-0" count={`${steps.filter((s) => s.done).length} of ${steps.length}`}>
        Steps in this card
      </SectionLabel>
      <ul className="bg-surface/30 border border-line-soft rounded-2xl p-1.5">
        {steps.map((s) => {
          const subs = subtasksFor(items, s.id);
          const here = s.id === current;
          return (
            <li key={s.id}>
              <Link
                href={`/projects/${card.id}/steps/${s.id}`}
                replace
                aria-current={here ? "page" : undefined}
                className={`flex min-h-11 items-center gap-2.5 rounded-lg px-2.5 ${
                  here ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "hover:bg-ink/5"
                }`}
              >
                <span
                  className={`flex size-5 shrink-0 items-center justify-center rounded-pill ${
                    s.done ? "bg-ok text-accent-ink" : "border-[1.5px] border-current opacity-60"
                  }`}
                >
                  {s.done && <CheckIcon className="size-3" />}
                </span>
                <span className={`min-w-0 flex-1 truncate text-[14px] ${s.done && !here ? "text-muted line-through" : ""}`}>
                  {s.title}
                </span>
                {here && subs.length > 0 && (
                  <span className="text-[11px] font-semibold">
                    {subs.filter((x) => x.done).length} of {subs.length}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A sub-task opened up: its details, photos, and Delete. */
function SubtaskDetails({ sub }: { sub: Item }) {
  const { photos, actions } = useStore();
  const subPhotos = photosFor(photos, { item_id: sub.id });
  const pill = "bg-surface/50 border border-line-soft flex min-h-11 items-center gap-2 rounded-md px-3.5 text-[14px] font-semibold text-ink";

  return (
    <div className="pb-3 pl-9">
      <div className="bg-field border border-line rounded-lg px-3 py-2">
        <AutoTextarea
          ariaLabel={`Details for ${sub.title}`}
          value={sub.details}
          placeholder="Details…"
          onSave={(details) => actions.updateItem(sub.id, { details })}
          className="min-h-10 text-[15px] leading-relaxed"
        />
      </div>
      {subPhotos.length > 0 && (
        <div className="mt-2.5">
          <PhotoGrid photos={subPhotos} owner={{ item_id: sub.id }} showAdd={false} />
        </div>
      )}
      <div className="mt-2.5 flex flex-wrap gap-2">
        <AddPhotoButton owner={{ item_id: sub.id }} className={pill}>
          <CameraIcon className="size-4 text-accent" /> Add photo
        </AddPhotoButton>
        <button
          type="button"
          onClick={() => {
            if (confirm(`Delete "${sub.title}"?`)) actions.deleteItem(sub.id);
          }}
          className="bg-surface/50 border border-line-soft flex min-h-11 items-center gap-1.5 rounded-md px-3.5 text-[14px] font-semibold text-err"
        >
          <TrashIcon className="size-4" /> Delete
        </button>
      </div>
    </div>
  );
}
