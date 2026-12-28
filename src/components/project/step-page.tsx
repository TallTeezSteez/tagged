"use client";

// A step's own page, laid out like a Things to-do (2026-10-23; it was
// design/Sub-task Page), Lists layout only; the Board layout keeps the A4 step window. The
// round ‹ back to the project, a "‹ Step 3 of 7 ›" pager and the ⋯; the Area line, the box
// and the title; the When chip once set; Notes (the step's details) in gray under the title
// with a row of small icons (Sub-task, When, To buy, Expense, Link, Photo, File); then the
// sub-tasks as plain rows (done ones fold to "✓ 2 completed · Show" on a phone, tap to check
// off with the box, one tap on the title highlights it and a double tap opens its sheet, or
// opens it inline on a computer; no arrows; swipe right for When, press and hold to reorder). To buy, Linked, the project budget and Photos and files show only once they
// have something. One column on a computer too. Obsidian and Drive links live on the project
// only. The step's To buy needs the step_links_and_buys migration;
// until it's applied it stays hidden.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AreaIcon } from "@/components/area-icon";
import { AutoTextarea } from "@/components/auto-textarea";
import { AddFileButton } from "@/components/card/files";
import { useIsDesktop } from "@/components/card/window";
import { FormattedNotes } from "@/components/formatted-notes";
import { TrashIcon } from "@/components/icons";
import { BackPill, Dots, RingCheck } from "@/components/ios";
import { BoxCheck } from "./ios-checklist";
import { useDoubleTap } from "@/lib/double-tap";
import { CalendarGlyph, CameraGlyph, CartGlyph, ClipGlyph, ICON_BTN, IconButton, IconRow, ListGlyph, MoneyGlyph } from "./things-icons";
import { AddPhotoButton, PhotoGrid } from "@/components/photos";
import { Sheet } from "@/components/sheet";
import { useUndoToast } from "@/components/undo-toast";
import { money, parseLink, parsePrice } from "@/lib/shopping";
import { attachmentsFor, checklistFor, photosFor, shoppingFor, subtasksFor, useStore } from "@/lib/store";
import type { Card, Item } from "@/lib/types";
import { useCardDrag } from "@/lib/use-card-drag";
import { BudgetCard, useProjectMoney } from "./money";
import { ChecklistPickBar, PickCircle } from "./checklist-pick";
import { PopMenu } from "./pop-menu";
import { EditBuySheet, Frame, PhotosAndFiles } from "./project-page";
import { reminderTime, StarGlyph, StepWhenButton, StepWhenSheet, SwipeRow } from "./when";

type SheetKind = "buy" | "sub" | null;


export function StepPage({ card, step }: { card: Card; step: Item }) {
  const desktop = useIsDesktop();
  const router = useRouter();
  const { folders, items, photos, attachments, shopping, shoppingReady, expensesReady, actions } = useStore();
  const projectMoney = useProjectMoney(card);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [openSub, setOpenSub] = useState<string | null>(null);
  const [whenFor, setWhenFor] = useState<Item | null>(null);
  const [editBuy, setEditBuy] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [adding, setAdding] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  // Picking sub-tasks (swipe one left, or ⋯ → Select sub-tasks): the picked ids, or null.
  const [picked, setPicked] = useState<string[] | null>(null);
  // One tap on a sub-task highlights it, a second opens it, like Things.
  const { tap, lit } = useDoubleTap();
  const [toast, showToast] = useUndoToast(desktop ? "bottom-8" : "bottom-[calc(max(1.5rem,env(safe-area-inset-bottom))+4.75rem)]", "z-[60]", true);
  const addRef = useRef<HTMLInputElement>(null);

  const projectHref = `/projects/${card.id}`;
  const stepHref = (id: string) => `${projectHref}/steps/${id}`;
  const folder = folders.find((f) => f.id === card.folder_id);
  const steps = checklistFor(items, card.id).filter((i) => !i.is_heading);
  const index = steps.findIndex((s) => s.id === step.id);
  const prev = steps[index - 1];
  const next = steps[index + 1];
  const subs = subtasksFor(items, step.id).sort((a, b) => a.position - b.position);
  const open = subs.filter((s) => !s.done);
  const done = subs.filter((s) => s.done);
  // The step's own links and things to buy arrive with the step_links_and_buys migration.
  const linksReady = "obsidian_url" in step;
  const whenReady = "when_on" in step;
  const buys = shoppingReady && linksReady ? shoppingFor(shopping, card.id).filter((b) => b.item_id === step.id).sort((a, b) => a.position - b.position) : [];
  const leftToBuy = buys.filter((b) => !b.bought);

  useEffect(() => {
    if (adding) addRef.current?.focus();
  }, [adding]);

  function toggle(i: Item) {
    actions.updateItem(i.id, { done: !i.done });
    if (!i.done) showToast(`Checked off “${i.title}”`, () => actions.updateItem(i.id, { done: false }));
  }
  function addExpense() {
    router.push(`${projectHref}?v=add&note=${encodeURIComponent(step.title)}&from=step-${step.id}`);
  }

  // ---------- Top ----------
  const pager = (
    <nav aria-label="Steps in this project" className="flex h-9 items-center rounded-pill bg-surface">
      <button
        type="button"
        aria-label="Previous step"
        disabled={!prev}
        onClick={() => prev && router.replace(stepHref(prev.id))}
        className="flex h-9 w-10 items-center justify-center text-accent disabled:text-overlay"
      >
        <svg width="8" height="13" viewBox="0 0 8 13" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
          <path d="M6.5 1.5l-5 5 5 5" />
        </svg>
      </button>
      <span className="min-w-16 text-center text-[14px] font-semibold text-muted tabular-nums">
        Step {index + 1} of {steps.length}
      </span>
      <button
        type="button"
        aria-label="Next step"
        disabled={!next}
        onClick={() => next && router.replace(stepHref(next.id))}
        className="flex h-9 w-10 items-center justify-center text-accent disabled:text-overlay"
      >
        <svg width="8" height="13" viewBox="0 0 8 13" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
          <path d="M1.5 1.5l5 5-5 5" />
        </svg>
      </button>
    </nav>
  );

  const more = (
    <PopMenu
      label="More"
      align="right"
      buttonClassName="flex size-9 shrink-0 items-center justify-center rounded-pill bg-surface text-accent"
      items={[
        ...(whenReady && !step.done ? [{ label: "When", icon: <StarGlyph className="size-[18px]" />, onClick: () => setWhenFor(step) }] : []),
        ...(subs.length ? [{ label: "Select sub-tasks", onClick: () => (setShowDone(true), setPicked([])) }] : []),
        {
          label: "Delete step",
          icon: <TrashIcon />,
          danger: true,
          onClick: () => {
            if (!confirm(`Delete "${step.title}" and its sub-tasks, photos, and files?`)) return;
            actions.deleteItem(step.id);
            router.push(projectHref);
          },
        },
      ]}
    >
      <Dots />
    </PopMenu>
  );

  const head = (
    <>
      <div className="flex h-11 items-center gap-2.5">
        <BackPill href={projectHref} label={card.title} keep />
        <span className="flex flex-1 justify-center">{pager}</span>
        {more}
      </div>
      <Link href={projectHref} className="mt-3.5 flex items-center gap-1.5 px-0.5 text-[13px] font-semibold tracking-[0.3px] text-muted uppercase">
        {folder && <AreaIcon folder={folder} size={14} />}
        <span className="truncate">
          {folder ? `${folder.name} · ` : ""}
          <span className="capitalize">{card.title}</span>
        </span>
      </Link>
      <div className="mt-2 flex items-start gap-3 px-0.5">
        <span className={desktop ? "mt-1" : "mt-0.5"}>
          <BoxCheck big label={step.done ? `Uncheck ${step.title}` : `Check off ${step.title}`} done={step.done} onClick={() => toggle(step)} />
        </span>
        <StepTitle value={step.title} done={step.done} big={desktop} onSave={(title) => actions.updateItem(step.id, { title })} />
      </div>
      {whenReady && !step.done && step.when_on && (
        <div className="mt-2 flex gap-1.5 pl-[36px]">
          <button
            type="button"
            onClick={() => setWhenFor(step)}
            className="flex h-7 items-center gap-1 rounded-pill px-2 text-[13px] font-semibold text-yellow hover:bg-surface"
          >
            <StarGlyph className="size-3.5" />
            <StepWhenLabel iso={step.when_on} />
            {step.remind_at && ` · ${reminderTime(step.remind_at)}`}
          </button>
        </div>
      )}
      {/* Notes right under the title, then Things' small icons with Tagged's extras. */}
      <div className="pl-[44px]">
        <FormattedNotes
          ariaLabel="Notes"
          value={step.details}
          placeholder="Notes"
          onSave={(d) => actions.updateItem(step.id, { details: d })}
          className="on-bg mt-1 min-h-6 text-[16px] leading-[22px]"
        />
        <IconRow className="mt-1 justify-start">
          <IconButton label="Add sub-task" onClick={() => setAdding(true)}>
            <ListGlyph />
          </IconButton>
          {whenReady && !step.done && (
            <IconButton label="When" active={!!step.when_on} onClick={() => setWhenFor(step)}>
              <CalendarGlyph />
            </IconButton>
          )}
          {shoppingReady && linksReady && (
            <IconButton label="Add something to buy" onClick={() => setSheet("buy")}>
              <CartGlyph />
            </IconButton>
          )}
          {expensesReady && (
            <IconButton label="Add an expense for this step" onClick={addExpense}>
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
        </IconRow>
        {fileError && <p role="alert" className="mt-1 text-[14px] font-semibold text-err">{fileError}</p>}
      </div>
    </>
  );

  // ---------- Sub-tasks ----------
  const shownSubs = desktop ? subs : open;
  const { ref: dragRef, target: drag } = useCardDrag<string>({
    place: (_id, _list, i) => i,
    onDrop(to) {
      const before = shownSubs.filter((i) => i.id !== to.id)[to.index]?.id ?? null;
      actions.moveItem(to.id, before);
    },
  });
  const others = drag ? shownSubs.filter((i) => i.id !== drag.id) : shownSubs;
  const slot = (key: string) => drag && <li key={key} style={{ height: drag.height }} className="drop-slot" />;

  const subRow = (s: Item) => {
    const pics = photosFor(photos, { item_id: s.id }).length;
    const expanded = desktop && openSub === s.id;
    return (
      <SwipeRow onWhen={!picked && whenReady && !s.done ? () => setWhenFor(s) : undefined} onSelect={picked ? undefined : () => setPicked([s.id])}>
        <div className={`group relative flex items-center gap-3 rounded-sm pl-1 ${desktop ? "min-h-[34px]" : "min-h-[46px]"} ${picked?.includes(s.id) ? "bg-accent-soft" : lit === s.id ? "bg-surface" : ""}`}>
          {picked && (
            <button
              type="button"
              aria-label={`${picked.includes(s.id) ? "Unpick" : "Pick"} ${s.title}`}
              aria-pressed={picked.includes(s.id)}
              onClick={() => setPicked(picked.includes(s.id) ? picked.filter((x) => x !== s.id) : [...picked, s.id])}
              className="absolute inset-0 z-10 flex items-center justify-end pr-3.5"
            >
              <PickCircle on={picked.includes(s.id)} />
            </button>
          )}
          <BoxCheck label={s.done ? `Uncheck ${s.title}` : `Check off ${s.title}`} done={s.done} onClick={() => toggle(s)} />
          <button
            type="button"
            aria-expanded={desktop ? expanded : undefined}
            onClick={(e) => tap(e, s.id, () => (desktop ? setOpenSub(expanded ? null : s.id) : (setOpenSub(s.id), setSheet("sub"))))}
            className="min-w-0 flex-1 self-stretch py-2 text-left"
          >
            <span className={`block leading-snug capitalize ${desktop ? "text-[16px]" : "text-[17px]"} ${s.done ? "text-muted line-through" : "on-bg"}`}>
              {s.title}
            </span>
          </button>
          {!picked && whenReady && !s.done && <StepWhenButton item={s} onOpen={() => setWhenFor(s)} />}
          {pics > 0 && <span className="text-[12px] text-muted">📷 {pics}</span>}
          <span className={picked ? "w-11 shrink-0" : "w-2 shrink-0"} />
        </div>
      </SwipeRow>
    );
  };

  const addRow = adding ? (
    <form
      className="flex min-h-[46px] items-center gap-3 pl-1"
      onSubmit={(e) => {
        e.preventDefault();
        const t = addRef.current?.value.trim();
        if (t) {
          actions.createItem(card.id, step.id, t);
          addRef.current!.value = "";
        } else setAdding(false);
      }}
    >
      <span className="size-[20px] shrink-0 rounded-xs border-2 border-overlay" aria-hidden />
      <input
        ref={addRef}
        aria-label="New sub-task"
        placeholder="Sub-task name"
        enterKeyHint="done"
        onBlur={(e) => {
          const t = e.target.value.trim();
          if (t) actions.createItem(card.id, step.id, t);
          setAdding(false);
        }}
        className="min-w-0 flex-1 bg-transparent py-2 text-[16px] outline-none placeholder:text-muted"
      />
    </form>
  ) : (
    <button type="button" onClick={() => setAdding(true)} className="flex h-10 w-full items-center gap-3 pl-1 text-left text-[15px] text-muted hover:text-accent">
      <span className="flex size-[20px] items-center justify-center text-[20px] leading-none" aria-hidden>
        +
      </span>
      New sub-task
    </button>
  );

  const subtasks = (
    <section aria-label="Sub-tasks" className="mt-6">
      <div ref={dragRef}>
        <ul data-column="step-subtasks">
          {others.map((s, i) => (
            <FragmentWithSlot key={s.id} slot={drag && drag.index === i ? slot(`slot-${s.id}`) : null}>
              <li data-card-id={s.id} className="select-none [-webkit-touch-callout:none]">
                {subRow(s)}
                {desktop && openSub === s.id && (
                  <div className="pr-3.5 pb-3.5 pl-12">
                    <SubtaskBody sub={s} inline onWhen={() => setWhenFor(s)} onDeleted={() => setOpenSub(null)} />
                  </div>
                )}
              </li>
            </FragmentWithSlot>
          ))}
          {drag && drag.index >= others.length && slot("slot-end")}
          {!desktop && done.length > 0 && (
            <li>
              <button type="button" onClick={() => setShowDone(!showDone)} className="flex min-h-10 w-full items-center gap-3 pl-1 text-left text-[15px] text-muted">
                <svg className="mx-0.5" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--ok)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
                <span className="flex-1">{done.length} completed</span>
                <span className="font-semibold text-accent">{showDone ? "Hide" : "Show"}</span>
              </button>
            </li>
          )}
          {!desktop && showDone && done.map((s) => <li key={s.id}>{subRow(s)}</li>)}
          <li>{addRow}</li>
        </ul>
      </div>
    </section>
  );

  // ---------- To buy ----------
  const toBuy = shoppingReady && linksReady && buys.length > 0 && (
    <section aria-label="To buy">
      <div className="flex items-baseline gap-2 px-1.5 pt-[18px] pb-1.5">
        <span className="flex-1 text-[15px] font-semibold">To buy</span>
        {buys.length > 0 && (
          <span className="text-[13px] text-muted">
            {leftToBuy.length} · {money(leftToBuy.reduce((n, b) => n + (b.price ?? 0), 0))}
          </span>
        )}
      </div>
      <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
        {buys.map((b) => (
          <div key={b.id} className="flex min-h-[52px] items-center gap-3 pl-3.5">
            <button
              type="button"
              aria-label={b.bought ? `Mark ${b.title} not bought` : `Mark ${b.title} bought`}
              onClick={() => {
                actions.updateShoppingItem(b.id, { bought: !b.bought });
                if (!b.bought) showToast(`Bought “${b.title}”`, () => actions.updateShoppingItem(b.id, { bought: false }));
              }}
              className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left"
            >
              <span className={`flex size-7 shrink-0 items-center justify-center rounded-pill ${b.bought ? "bg-ok text-accent-ink" : "bg-warn-soft text-warn"}`} aria-hidden>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  {b.bought ? (
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  ) : (
                    <>
                      <path d="M3 4h2.5l2.2 11h10.6L20.5 8H6.7" />
                      <circle cx="9" cy="19.5" r="1.4" />
                      <circle cx="17" cy="19.5" r="1.4" />
                    </>
                  )}
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-[16px] ${b.bought ? "text-muted line-through" : ""}`}>{b.title}</span>
                <span className={`block text-[12px] font-semibold ${b.bought ? "text-ok" : "text-warn"}`}>{b.bought ? "Bought" : "On the shopping list"}</span>
              </span>
            </button>
            {b.link && (
              <a href={b.link} target="_blank" rel="noopener noreferrer" className="text-[13px] font-semibold text-accent">
                Open
              </a>
            )}
            {b.price != null && <span className="text-[14px] font-semibold tabular-nums">{money(b.price)}</span>}
            <button type="button" aria-label={`Edit ${b.title}`} onClick={() => setEditBuy(b.id)} className="flex size-11 shrink-0 items-center justify-center text-muted">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
                <path d="m13.5 6.5 4 4" />
              </svg>
            </button>
          </div>
        ))}
        <button type="button" onClick={() => setSheet("buy")} className="flex min-h-[48px] w-full items-center gap-3 px-3.5 text-left text-[16px] font-semibold text-accent">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          Add something to buy
        </button>
      </section>
    </section>
  );

  // ---------- Budget ----------
  const budget = expensesReady && (projectMoney.budget !== null || projectMoney.list.length > 0) && (
    <section aria-label="Project budget">
      <div className="flex items-baseline px-1.5 pt-[18px] pb-0">
        <span className="flex-1 text-[15px] font-semibold">Project budget</span>
        <button type="button" onClick={addExpense} className="text-[14px] font-semibold text-accent">
          + Expense for this step
        </button>
      </div>
      <BudgetCard card={card} />
    </section>
  );

  const hasFiles = photosFor(photos, { item_id: step.id }).length > 0 || attachmentsFor(attachments, { item_id: step.id }).length > 0;
  const files = hasFiles && <PhotosAndFiles owner={{ item_id: step.id }} thumb={desktop ? 64 : 72} />;

  const sheets = (
    <>
      {sheet === "buy" && <AddBuySheet card={card} step={step} onClose={() => setSheet(null)} />}
      {sheet === "sub" && openSub && subs.find((s) => s.id === openSub) && (
        <Sheet open onClose={() => (setSheet(null), setOpenSub(null))} title={`Sub-task · ${step.title}`}>
          <SubtaskBody
            sub={subs.find((s) => s.id === openSub)!}
            onWhen={() => setWhenFor(subs.find((s) => s.id === openSub)!)}
            onDeleted={() => (setSheet(null), setOpenSub(null))}
          />
        </Sheet>
      )}
      {picked && <ChecklistPickBar kind="sub" cardId={card.id} stepId={step.id} ids={picked} onExit={() => setPicked(null)} onToast={showToast} />}
      {whenFor && <StepWhenSheet item={whenFor} onClose={() => setWhenFor(null)} onDone={showToast} />}
      {editBuy && <EditBuySheet id={editBuy} onClose={() => setEditBuy(null)} />}
    </>
  );

  if (desktop)
    return (
      <Frame wide>
        <div>
          {head}
          {subtasks}
          {toBuy}
          {budget}
          {files}
        </div>
        {sheets}
        {toast}
      </Frame>
    );

  return (
    <Frame>
      {head}
      {subtasks}
      {toBuy}
      {budget}
      {files}
      {sheets}
      {toast}
    </Frame>
  );
}

/** A slot shown just before a row while dragging. */
function FragmentWithSlot({ slot, children }: { slot: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      {slot}
      {children}
    </>
  );
}

function StepWhenLabel({ iso }: { iso: string }) {
  const today = new Date();
  const t = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  if (iso <= t) return <>Today</>;
  const d = new Date(`${iso}T12:00:00`);
  return <>{d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</>;
}

/** The step's title: tap to edit, grows to fit. */
function StepTitle({ value, done, big, onSave }: { value: string; done: boolean; big: boolean; onSave: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const cls = `min-w-0 flex-1 font-semibold text-[28px] leading-9`;
  if (!editing)
    return (
      <h1 className={`${cls} cursor-text capitalize ${done ? "text-muted" : ""}`} onClick={() => (setText(value), setEditing(true))}>
        {value}
      </h1>
    );
  const finish = () => {
    setEditing(false);
    if (text.trim() && text.trim() !== value) onSave(text.trim());
  };
  return (
    <textarea
      autoFocus
      aria-label="Step name"
      value={text}
      rows={1}
      onChange={(e) => setText(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          finish();
        }
        if (e.key === "Escape") setEditing(false);
      }}
      ref={(el) => {
        if (el) {
          el.style.height = "auto";
          el.style.height = `${el.scrollHeight}px`;
        }
      }}
      className={`${cls} resize-none overflow-hidden rounded-sm bg-surface px-1 outline-none`}
    />
  );
}

/** A sub-task opened: its title and check, When, details, photos, and Delete. A sheet on a
 *  phone, inline under its row on a computer. */
function SubtaskBody({ sub, inline = false, onWhen, onDeleted }: { sub: Item; inline?: boolean; onWhen: () => void; onDeleted: () => void }) {
  const { actions } = useStore();
  const whenReady = "when_on" in sub;
  const remove = () => {
    if (!confirm(`Delete "${sub.title}"?`)) return;
    actions.deleteItem(sub.id);
    onDeleted();
  };
  if (inline)
    return (
      <div className="flex flex-col gap-2.5">
        <div className="rounded-md bg-well px-3 py-2">
          <AutoTextarea
            ariaLabel={`Details for ${sub.title}`}
            value={sub.details}
            placeholder="Add details…"
            onSave={(details) => actions.updateItem(sub.id, { details })}
            className="min-h-6 text-[15px] leading-relaxed"
          />
        </div>
        <SubPhotos sub={sub} />
        <div className="flex flex-wrap gap-2">
          <AddPhotoButton owner={{ item_id: sub.id }} className="h-[34px] rounded-pill bg-well px-3.5 text-[14px] font-semibold text-accent">
            Add photo
          </AddPhotoButton>
          {whenReady && !sub.done && (
            <button type="button" onClick={onWhen} className="h-[34px] rounded-pill bg-well px-3.5 text-[14px] font-semibold text-yellow">
              {sub.when_on ? <StepWhenLabel iso={sub.when_on} /> : "When"}
            </button>
          )}
          <button type="button" onClick={remove} className="h-[34px] rounded-pill bg-well px-3.5 text-[14px] font-semibold text-err">
            Delete
          </button>
        </div>
      </div>
    );
  return (
    <div className="flex flex-col gap-3 pt-1">
      <div className="flex items-start gap-3">
        <span className="mt-1">
          <RingCheck label={sub.done ? `Uncheck ${sub.title}` : `Check off ${sub.title}`} size={26} done={sub.done} onClick={() => actions.updateItem(sub.id, { done: !sub.done })} />
        </span>
        <StepTitle value={sub.title} done={sub.done} big={false} onSave={(title) => actions.updateItem(sub.id, { title })} />
      </div>
      {whenReady && (
        <section className="border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden bg-well">
          <button type="button" onClick={onWhen} className="flex min-h-[48px] w-full items-center gap-3 px-3.5 text-left">
            <StarGlyph className="size-[18px] text-yellow" />
            <span className="flex-1 text-[16px]">When</span>
            <span className="text-[16px] text-muted">
              {sub.when_on ? <StepWhenLabel iso={sub.when_on} /> : "None"}
              {sub.remind_at && ` · ${reminderTime(sub.remind_at)}`}
            </span>
          </button>
        </section>
      )}
      <div className="border border-line-soft rounded-lg bg-well px-3.5 py-3">
        <AutoTextarea
          ariaLabel={`Details for ${sub.title}`}
          value={sub.details}
          placeholder="Add details…"
          onSave={(details) => actions.updateItem(sub.id, { details })}
          className="min-h-12 text-[16px] leading-relaxed"
        />
      </div>
      <SubPhotos sub={sub} />
      <section className="border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden bg-well">
        <AddPhotoButton owner={{ item_id: sub.id }} className="flex min-h-[48px] w-full items-center gap-3 px-3.5 text-left text-[16px] text-accent">
          Add photo
        </AddPhotoButton>
        <button type="button" onClick={remove} className="flex min-h-[48px] w-full items-center gap-3 px-3.5 text-left text-[16px] text-err">
          <TrashIcon className="size-5" /> Delete sub-task
        </button>
      </section>
    </div>
  );
}

function SubPhotos({ sub }: { sub: Item }) {
  const { photos } = useStore();
  const list = photosFor(photos, { item_id: sub.id });
  if (!list.length) return null;
  return <PhotoGrid photos={list} owner={{ item_id: sub.id }} showAdd={false} />;
}

/** Something to buy for this step: goes on the project's shopping list, tied to the step. */
export function AddBuySheet({ card, step, onClose }: { card: Card; step: Item; onClose: () => void }) {
  const { actions } = useStore();
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [added, setAdded] = useState(0);
  const field = "w-full rounded-lg bg-well px-3.5 py-3 text-[16px] outline-none placeholder:text-muted";
  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const p = parsePrice(price);
    const l = parseLink(link);
    if (p === "bad") return setError("Type the price as a number, like 24.99.");
    if (l === "bad") return setError("That link doesn't look right.");
    actions.createShoppingItem(card.id, { title: title.trim(), price: p, link: l }, step.id);
    setTitle("");
    setPrice("");
    setLink("");
    setError("");
    setAdded((n) => n + 1);
  }
  return (
    <Sheet open onClose={onClose} title="Something to buy">
      <form onSubmit={add} className="flex flex-col gap-2.5 pt-2">
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What to buy, like 2x4 studs ×40" className={field} enterKeyHint="done" />
        <div className="flex gap-2">
          <input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="$ Price" inputMode="decimal" className={`${field} w-32 shrink-0`} />
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link (optional)" inputMode="url" autoCapitalize="off" className={field} />
        </div>
        {error && <p role="alert" className="text-[13px] font-semibold text-err">{error}</p>}
        <button type="submit" disabled={!title.trim()} className="bg-accent hover:bg-accent-hover text-accent-ink mt-1 min-h-[50px] rounded-md text-[17px] font-semibold">
          Add to the shopping list
        </button>
        {added > 0 && <p className="text-center text-[13px] text-muted">Added {added}. It also shows on the project. Type another, or close.</p>}
      </form>
    </Sheet>
  );
}
