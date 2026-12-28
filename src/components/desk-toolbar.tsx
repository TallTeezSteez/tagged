"use client";

// The computer's bottom toolbar, like Things 3 on the Mac: a bar
// across the bottom of the page with New To-Do (+), New Project (⊕, inside an Area), When,
// Move and Quick Find. When and Move act on the row picked out by one tap (`useSelected`), or
// on `fallback` (the open project on a project page); with nothing to act on they stay gray.
// Computer only (1024px and up); the phone keeps its floating + and bars.
import { useState } from "react";
import { FolderSheet } from "@/components/folder-sheet";
import { PlusIcon, SearchIcon } from "@/components/icons";
import { CalendarGlyph } from "@/components/project/things-icons";
import { StepWhenSheet, TodoWhenSheet, WhenSheet } from "@/components/project/when";
import { useSelected, type Selected } from "@/lib/selection";
import { useStore } from "@/lib/store";

export function DeskToolbar({
  onNew,
  newLabel = "New To-Do",
  onNewProject,
  onNewHeading,
  fallback = null,
  onToast,
}: {
  onNew: () => void;
  newLabel?: string;
  /** Inside an Area: New Project (⊕). */
  onNewProject?: () => void;
  /** Inside a project: New Heading, like Things. */
  onNewHeading?: () => void;
  /** What When and Move act on when no row is picked (a project page's own project). */
  fallback?: Selected;
  onToast?: (label: string, undo: () => void) => void;
}) {
  const picked = useSelected();
  const { cards, items, todos, actions } = useStore();
  const [sheet, setSheet] = useState<"when" | "move" | null>(null);
  const sel = picked ?? fallback;
  const card = sel?.kind === "project" ? cards.find((c) => c.id === sel.id) : undefined;
  const step = sel?.kind === "step" ? items.find((i) => i.id === sel.id) : undefined;
  const todo = sel?.kind === "todo" ? todos.find((t) => t.id === sel.id) : undefined;
  const canWhen = !!(card ? "when_on" in card && card.status !== "done" : step ? "when_on" in step && !step.done : todo);
  // Steps move to another project with their pick bar (swipe left or ⋯ → Select steps).
  const canMove = !!(card || todo);

  return (
    <>
      <ToolbarBar
        onNew={onNew}
        newLabel={newLabel}
        onNewProject={onNewProject ?? onNewHeading}
        newProjectLabel={onNewHeading && !onNewProject ? "New Heading" : undefined}
        secondIcon={onNewHeading && !onNewProject ? "heading" : "project"}
        onWhen={canWhen ? () => setSheet("when") : undefined}
        onMove={canMove ? () => setSheet("move") : undefined}
        moveHint={step ? "Move steps: swipe left or ⋯ → Select steps" : undefined}
      />
      {sheet === "when" && card && <WhenSheet card={card} onClose={() => setSheet(null)} onDone={onToast} />}
      {sheet === "when" && step && <StepWhenSheet item={step} onClose={() => setSheet(null)} onDone={onToast} />}
      {sheet === "when" && todo && (
        <TodoWhenSheet todo={todo} onClose={() => setSheet(null)} onDone={onToast} />
      )}
      {sheet === "move" && card && (
        <FolderSheet
          value={card.folder_id}
          onClose={() => setSheet(null)}
          onSave={(folder_id) => {
            const was = card.folder_id;
            actions.updateCard(card.id, { folder_id });
            onToast?.("Moved", () => actions.updateCard(card.id, { folder_id: was }));
          }}
        />
      )}
      {sheet === "move" && todo && (
        <FolderSheet
          value={todo.folder_id}
          onClose={() => setSheet(null)}
          onSave={(folder_id) => {
            // A to-do always belongs to an Area.
            if (!folder_id) return;
            const was = todo.folder_id;
            actions.updateTodo(todo.id, { folder_id });
            onToast?.("Moved", () => actions.updateTodo(todo.id, { folder_id: was }));
          }}
        />
      )}
    </>
  );
}

/** The bar itself, shared by Personal (`DeskToolbar`), Work mode and the app shell's plain bar
 *  (`ShellToolbar`): +, ⊕, When, Move and Quick Find as wide pills, always all five in the same
 *  spots on every page; ⊕, When and Move are gray when there's
 *  nothing for them to do. */
export function ToolbarBar({
  onNew,
  newLabel = "New To-Do",
  onNewProject,
  newProjectLabel = "New Project",
  onWhen,
  onMove,
  moveHint,
  secondIcon = "project",
  base = false,
}: {
  onNew: () => void;
  newLabel?: string;
  onNewProject?: () => void;
  newProjectLabel?: string;
  /** The second button's look: ⊕ New Project, or Things' New Heading (a box with a +). */
  secondIcon?: "project" | "heading";
  onWhen?: () => void;
  onMove?: () => void;
  moveHint?: string;
  /** The app shell's plain bar, drawn under a page's own bar (which covers it exactly). */
  base?: boolean;
}) {
  // Wide pills like Things' (110px): an outline and a soft fill on hover.
  const btn =
    "flex h-9 w-[110px] items-center justify-center rounded-pill border border-transparent text-muted hover:border-line hover:bg-well hover:text-ink disabled:opacity-35 disabled:hover:border-transparent disabled:hover:bg-transparent [&_svg]:size-[21px]";
  return (
    // Gone from the screen: the bar takes no room and can't be seen or
    // tabbed to, but its buttons stay so the keyboard shortcuts (n, ⌥⌘N, ⇧⌘N, ⌘F) and the When /
    // Move sheets keep working. New To-Do and New Project are in each list's menus and + New.
    <div aria-hidden className={`desk-toolbar invisible pointer-events-none fixed bottom-0 left-0 ${base ? "z-20" : "z-30"} hidden h-0 w-0 overflow-hidden lg:block`}>
      <div className="mx-auto flex h-full max-w-[760px] items-center justify-evenly">
        <button type="button" data-shortcut="new" aria-label={newLabel} title={newLabel} onClick={onNew} className={btn}>
          <PlusIcon />
        </button>
        <button
          type="button"
          data-shortcut={onNewProject ? (secondIcon === "heading" ? "new-heading" : "new-project") : undefined}
          aria-label={newProjectLabel}
          title={newProjectLabel}
          disabled={!onNewProject}
          onClick={onNewProject}
          className={btn}
        >
          {secondIcon === "heading" ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z" />
              <path d="M12 8.5v7M8.5 12h7" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v8M8 12h8" />
            </svg>
          )}
        </button>
        <button type="button" aria-label="When" title="When" disabled={!onWhen} onClick={onWhen} className={btn}>
          <CalendarGlyph />
        </button>
        <button type="button" aria-label="Move" title={moveHint ?? "Move"} disabled={!onMove} onClick={onMove} className={btn}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 12h15M13 6l6 6-6 6" />
          </svg>
        </button>
        <button type="button" data-shortcut="find" aria-label="Quick Find" title="Quick Find" onClick={() => document.getElementById("quick-find-input")?.focus()} className={btn}>
          <SearchIcon />
        </button>
      </div>
    </div>
  );
}
