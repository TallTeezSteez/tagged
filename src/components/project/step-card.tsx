"use client";

// A step opened in place on the project page, like a Things to-do:
// double-tapping a step's title turns its row into a card with the box and the title (type to rename),
// Notes (the step's details), its sub-tasks, things to buy, photos and files when it has
// any, and a row of small icons at the bottom right: When, Sub-task, To buy, Expense,
// Photo, File, then Open (the full step page) and Delete. Enter in the title, Escape or a tap
// outside closes it.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AddFileButton } from "@/components/card/files";
import { FormattedNotes } from "@/components/formatted-notes";
import { AddPhotoButton } from "@/components/photos";
import { money } from "@/lib/shopping";
import { attachmentsFor, photosFor, shoppingFor, subtasksFor, useStore } from "@/lib/store";
import type { Card, Item } from "@/lib/types";
import { BoxCheck } from "./ios-checklist";
import { EditBuySheet, PhotosAndFiles } from "./project-page";
import { AddBuySheet } from "./step-page";
import {
  BinGlyph,
  CalendarGlyph,
  CameraGlyph,
  CartGlyph,
  ClipGlyph,
  ExpandGlyph,
  ICON_BTN,
  IconButton,
  IconRow,
  ListGlyph,
  MoneyGlyph,
} from "./things-icons";
import { reminderTime, StepWhenSheet, StepWhenTag } from "./when";

export function StepCard({
  card,
  step,
  desktop,
  onClose,
  onToggle,
  onToast,
}: {
  card: Card;
  step: Item;
  desktop: boolean;
  onClose: () => void;
  onToggle: (step: Item) => void;
  onToast?: (label: string, undo: () => void) => void;
}) {
  const router = useRouter();
  const { items, photos, attachments, shopping, shoppingReady, expensesReady, actions } = useStore();
  const [title, setTitle] = useState(step.title);
  const [sheet, setSheet] = useState<"buy" | "when" | null>(null);
  const [editBuy, setEditBuy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLInputElement>(null);

  const subs = subtasksFor(items, step.id).sort((a, b) => a.position - b.position);
  const linksReady = "obsidian_url" in step;
  const whenReady = "when_on" in step;
  const buys = shoppingReady && linksReady ? shoppingFor(shopping, card.id).filter((b) => b.item_id === step.id && !b.bought) : [];
  const hasFiles = photosFor(photos, { item_id: step.id }).length > 0 || attachmentsFor(attachments, { item_id: step.id }).length > 0;
  const busy = sheet !== null || editBuy !== null;

  function saveTitle() {
    const t = title.trim();
    if (t && t !== step.title) actions.updateItem(step.id, { title: t });
  }
  function close() {
    saveTitle();
    onClose();
  }

  // A tap outside closes it (not while one of its sheets or menus is open).
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (busy) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || root.current?.contains(t) || t.closest?.("[role=dialog], [role=menu]")) return;
      closeRef.current();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [busy]);

  useEffect(() => {
    if (adding) addRef.current?.focus();
  }, [adding]);

  function addSub(text: string) {
    const t = text.trim();
    if (t) actions.createItem(card.id, step.id, t);
  }

  return (
    <div
      ref={root}
      data-no-drag
      className="bg-surface border border-line-soft shadow-raised rounded-md my-2 px-3 pt-2.5 pb-2"
    >
      <div className="flex items-center gap-3 pl-1">
        <BoxCheck label={step.title} done={step.done} onClick={() => onToggle(step)} />
        <input
          autoFocus={desktop}
          aria-label="Step name"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              close();
            }
          }}
          className={`min-w-0 flex-1 bg-transparent py-1 outline-none ${desktop ? "text-[16px]" : "text-[17px]"} ${step.done ? "text-muted line-through" : ""}`}
        />
        {step.when_on && <StepWhenTag iso={step.when_on} />}
      </div>

      <div className="pl-[33px]">
        <FormattedNotes
          ariaLabel="Notes"
          value={step.details}
          placeholder="Notes"
          onSave={(d) => actions.updateItem(step.id, { details: d })}
          className="mt-1 min-h-6 text-[15px] leading-[21px]"
        />

        {(subs.length > 0 || adding) && (
          <ul className="mt-2 border-t border-line-soft pt-1">
            {subs.map((s) => (
              <li key={s.id} className="flex min-h-9 items-center gap-2.5 border-b border-line-soft">
                <BoxCheck
                  label={s.title}
                  small
                  done={s.done}
                  onClick={() => {
                    actions.updateItem(s.id, { done: !s.done });
                    if (!s.done) onToast?.(`Checked off “${s.title}”`, () => actions.updateItem(s.id, { done: false }));
                  }}
                />
                <span className={`min-w-0 flex-1 truncate text-[15px] capitalize ${s.done ? "text-muted line-through" : ""}`}>{s.title}</span>
              </li>
            ))}
            {adding && (
              <li className="flex min-h-9 items-center gap-2.5">
                <span className="size-4 shrink-0 rounded-xs border-2 border-overlay" aria-hidden />
                <input
                  ref={addRef}
                  aria-label="New sub-task"
                  placeholder="Sub-task"
                  enterKeyHint="done"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const v = e.currentTarget.value;
                      if (!v.trim()) return setAdding(false);
                      addSub(v);
                      e.currentTarget.value = "";
                    }
                  }}
                  onBlur={(e) => {
                    addSub(e.target.value);
                    setAdding(false);
                  }}
                  className="min-w-0 flex-1 bg-transparent py-1 text-[15px] outline-none placeholder:text-muted"
                />
              </li>
            )}
          </ul>
        )}

        {buys.length > 0 && (
          <ul className="mt-2">
            {buys.map((b) => (
              <li key={b.id} className="flex min-h-9 items-center gap-2.5 text-[15px]">
                <button
                  type="button"
                  aria-label={`Mark ${b.title} bought`}
                  onClick={() => {
                    actions.updateShoppingItem(b.id, { bought: true });
                    onToast?.(`Bought “${b.title}”`, () => actions.updateShoppingItem(b.id, { bought: false }));
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span className="text-warn [&_svg]:size-4">
                    <CartGlyph />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{b.title}</span>
                </button>
                {b.price != null && <span className="font-semibold tabular-nums">{money(b.price)}</span>}
                <button type="button" onClick={() => setEditBuy(b.id)} className="text-[13px] font-semibold text-accent">
                  Edit
                </button>
              </li>
            ))}
          </ul>
        )}

        {hasFiles && (
          <div className="-mx-1.5 -mt-2">
            <PhotosAndFiles owner={{ item_id: step.id }} thumb={56} />
          </div>
        )}
        {fileError && <p role="alert" className="mt-2 text-[13px] font-semibold text-err">{fileError}</p>}
      </div>

      <IconRow className="mt-2">
        {whenReady && !step.done && (
          <IconButton label={step.when_on ? `When: change${step.remind_at ? ` (reminder ${reminderTime(step.remind_at)})` : ""}` : "When"} active={!!step.when_on} onClick={() => setSheet("when")}>
            <CalendarGlyph />
          </IconButton>
        )}
        <IconButton label="Add sub-task" onClick={() => setAdding(true)}>
          <ListGlyph />
        </IconButton>
        {shoppingReady && linksReady && (
          <IconButton label="Add something to buy" onClick={() => setSheet("buy")}>
            <CartGlyph />
          </IconButton>
        )}
        {expensesReady && (
          <IconButton
            label="Add an expense for this step"
            onClick={() => router.push(`/projects/${card.id}?v=add&note=${encodeURIComponent(step.title)}&from=step-${step.id}`)}
          >
            <MoneyGlyph />
          </IconButton>
        )}
        <AddPhotoButton owner={{ item_id: step.id }} className={ICON_BTN}>
          <CameraGlyph />
          <span className="sr-only">Add photo</span>
        </AddPhotoButton>
        <AddFileButton owner={{ item_id: step.id }} onError={setFileError} className={ICON_BTN}>
          <ClipGlyph />
          <span className="sr-only">Add file</span>
        </AddFileButton>
        <span className="mx-1 h-5 w-px bg-line-soft" aria-hidden />
        <Link href={`/projects/${card.id}/steps/${step.id}`} aria-label="Open step page" title="Open step page" className={ICON_BTN}>
          <ExpandGlyph />
        </Link>
        <IconButton
          label="Delete step"
          onClick={() => {
            if (!confirm(`Delete "${step.title}" and its sub-tasks, photos, and files?`)) return;
            actions.deleteItem(step.id);
            onClose();
          }}
        >
          <BinGlyph />
        </IconButton>
      </IconRow>

      {sheet === "when" && <StepWhenSheet item={step} onClose={() => setSheet(null)} onDone={onToast} />}
      {sheet === "buy" && <AddBuySheet card={card} step={step} onClose={() => setSheet(null)} />}
      {editBuy && <EditBuySheet id={editBuy} onClose={() => setEditBuy(null)} />}
    </div>
  );
}
