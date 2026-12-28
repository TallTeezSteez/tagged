"use client";

// Two panes:
// in Inbox, Today, Upcoming, Anytime, Someday, Logbook, every Area page and the Archive, a
// double click on a project opens it in a pane to the right of the list (?pane=<id>) instead of
// a page of its own, so the list stays in view; an Inbox capture opens there too (?pane=in:<id>).
// A project opened anywhere else on a computer (the menu, Quick Find, Home) lands beside the list
// it belongs to (projectPaneHref). The line between them drags to resize (kept per device);
// ↗ opens the full page and ✕ closes the pane.
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { CHORE_PANE, INBOX_PANE, MAINT_PANE, PANE_LISTS, STEP_PANE, TODO_PANE, useClosePane } from "@/lib/in-pane";
import { EmptyPane, SplitPane } from "@/components/split-pane";
import { StepCard } from "@/components/project/step-card";
import { ItemWindow } from "@/components/maintenance-window";
import { ChoreDetail } from "@/components/chores-view";
import { TodoCard } from "@/components/project/todo-card";
import { TodoWhenSheet } from "@/components/project/when";
import { useUndoToast } from "@/components/undo-toast";
import { useStore } from "@/lib/store";
import ProjectsLists, { InboxCapturePane } from "@/app/(app)/projects/lists";
import { ProjectPage } from "@/components/project/project-page";
import { useIsDesktop } from "@/components/card/window";

export { EmptyPane, SplitPane };

/** The project in the pane. `?full=1` keeps the full page from sending it back into a pane. */
export function ProjectInPane({ id }: { id: string }) {
  return <ProjectPage key={id} cardId={id} />;
}

/** The Lists page, with the project (or Inbox capture) pane beside it when one is open. */
export function ListsWithPane() {
  const params = useSearchParams();
  const desktop = useIsDesktop();
  const pane = params.get("pane");
  const list = params.get("l") ?? (params.get("f") ? "area" : "");
  // On a computer these lists always show two panes; the right
  // one waits with a hint until something is opened.
  if (!desktop || !PANE_LISTS.includes(list)) return <ProjectsLists />;
  if (!pane)
    return (
      <SplitPane left={<ProjectsLists />} empty>
        <EmptyPane text={list === "inbox" ? "Click a capture to open it here" : undefined} />
      </SplitPane>
    );
  if (pane.startsWith(TODO_PANE))
    return (
      <SplitPane left={<ProjectsLists />}>
        <TodoInPane id={pane.slice(TODO_PANE.length)} />
      </SplitPane>
    );
  if (pane.startsWith(STEP_PANE))
    return (
      <SplitPane left={<ProjectsLists />}>
        <StepInPane id={pane.slice(STEP_PANE.length)} />
      </SplitPane>
    );
  if (pane.startsWith(MAINT_PANE))
    return (
      <SplitPane left={<ProjectsLists />} full={`/maintenance?view=maintenance&pane=${pane}`}>
        <MaintInPane id={pane.slice(MAINT_PANE.length)} />
      </SplitPane>
    );
  if (pane.startsWith(CHORE_PANE))
    return (
      <SplitPane left={<ProjectsLists />} full={`/maintenance?view=chores&pane=${pane}`}>
        <ChoreInPane id={pane.slice(CHORE_PANE.length)} />
      </SplitPane>
    );
  if (pane.startsWith(INBOX_PANE))
    return (
      <SplitPane left={<ProjectsLists />}>
        <InboxCapturePane id={pane.slice(INBOX_PANE.length)} />
      </SplitPane>
    );
  return (
    <SplitPane left={<ProjectsLists />} full={`/projects/${pane}?full=1`}>
      <ProjectInPane id={pane} />
    </SplitPane>
  );
}

/** An Area to-do in the pane: its card, opened, with Convert to project. */
function TodoInPane({ id }: { id: string }) {
  const { todos } = useStore();
  const close = useClosePane();
  const [when, setWhen] = useState(false);
  const [toast, showToast] = useUndoToast("bottom-20");
  const todo = todos.find((t) => t.id === id);
  if (!todo) return <EmptyPane text="This to-do was moved or deleted" />;
  return (
    <>
      <TodoCard key={todo.id} todo={todo} pane onClose={close} onWhen={() => setWhen(true)} onToast={showToast} />
      {when && <TodoWhenSheet todo={todo} onClose={() => setWhen(false)} onDone={showToast} />}
      {toast}
    </>
  );
}

/** A project's step in the pane (from Today or Upcoming, 2026-11-14): its card, opened, with
 *  its notes, sub-tasks, To buy, photos and files; Open goes to the step page. */
function StepInPane({ id }: { id: string }) {
  const { items, cards, actions } = useStore();
  const close = useClosePane();
  const [toast, showToast] = useUndoToast("bottom-20");
  const step = items.find((i) => i.id === id);
  const card = step && cards.find((c) => c.id === step.card_id);
  if (!step || !card) return <EmptyPane text="This step was moved or deleted" />;
  return (
    <div className="px-6 pt-6 pb-16">
      <div className="mb-3 pr-12 text-[13px] text-muted capitalize">{card.title}</div>
      <StepCard
        key={step.id}
        card={card}
        step={step}
        desktop
        onClose={close}
        onToggle={(s) => {
          actions.updateItem(s.id, { done: !s.done });
          showToast(`${s.title} ${s.done ? "unchecked" : "done"}`, () => actions.updateItem(s.id, { done: s.done }));
        }}
        onToast={showToast}
      />
      {toast}
    </div>
  );
}

/** A maintenance item in the pane: the item window's editor, notes and all. */
function MaintInPane({ id }: { id: string }) {
  const { maintenance } = useStore();
  const close = useClosePane();
  const item = maintenance.find((m) => m.id === id);
  if (!item) return <EmptyPane text="This item was deleted" />;
  return <ItemWindow key={item.id} item={item} desktop pane onClose={close} />;
}

/** A chore in the pane: its week, who, which days and notes. */
function ChoreInPane({ id }: { id: string }) {
  const { chores } = useStore();
  const close = useClosePane();
  const chore = chores.find((c) => c.id === id);
  if (!chore) return <EmptyPane text="This chore was deleted" />;
  return <ChoreDetail key={chore.id} chore={chore} onClose={close} />;
}
