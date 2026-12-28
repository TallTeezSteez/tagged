// The AI page's helpers: the text picture of your board it sends, and running the changes
// you approved in a "Do it" card (with Undo). Takes the store's data, already filtered to
// what your own login sees (forViewer), so nothing private goes out.
import type { AiAction } from "@/lib/ai";
import { addDays } from "@/lib/dates";
import type { Card, Folder, Item, MaintenanceItem, Todo } from "@/lib/types";
import type { useStore } from "@/lib/store";

type Store = ReturnType<typeof useStore>;

/** About 60 KB at most: Areas with their open projects, next steps and to-dos, then Upkeep. */
export function boardSnapshot(s: Pick<Store, "cards" | "folders" | "items" | "todos" | "maintenance" | "inbox">, today: string) {
  const open = s.cards.filter((c) => !c.archived_at && c.status !== "done");
  const line = (c: Card) => {
    const steps = s.items.filter((i) => i.card_id === c.id && !i.parent_id && !i.is_heading);
    const left = steps.filter((i) => !i.done);
    const bits = [
      c.status === "someday" ? "Someday" : c.status === "doing" ? "Doing" : c.status === "on_hold" ? "On hold" : "Up next",
      c.due_date && `due ${c.due_date}${c.due_date < today ? " (LATE)" : ""}`,
      c.when_on && `when ${c.when_on}`,
      c.assignee && `for ${c.assignee}`,
      c.priority === "high" && "high priority",
      steps.length && `${steps.length - left.length}/${steps.length} steps done`,
    ].filter(Boolean);
    const next = left.slice(0, 4).map((i: Item) => `\n    - step [${i.id}] ${i.title}${i.when_on ? ` (when ${i.when_on})` : ""}`).join("");
    return `  - project [${c.id}] ${c.title} (${bits.join(", ")})${next}`;
  };
  const todo = (t: Todo) => `  - to-do [${t.id}] ${t.title}${t.when_on ? ` (when ${t.when_on})` : ""}`;
  const area = (f: Folder) => {
    const ps = open.filter((c) => c.folder_id === f.id);
    const ts = s.todos.filter((t) => t.folder_id === f.id && !t.done);
    if (!ps.length && !ts.length) return `Area "${f.name}": empty`;
    return [`Area "${f.name}":`, ...ps.map(line), ...ts.map(todo)].join("\n");
  };
  const soon = addDays(today, 30);
  const upkeep = s.maintenance
    .filter((m: MaintenanceItem) => m.next_due <= soon)
    .sort((a, b) => a.next_due.localeCompare(b.next_due))
    .map((m) => `  - ${m.title} (next due ${m.next_due}${m.next_due < today ? ", LATE" : ""})`);
  const done = s.cards
    .filter((c) => c.status === "done" && c.completed_at && c.completed_at.slice(0, 10) >= addDays(today, -7))
    .map((c) => `  - ${c.title} (done ${c.completed_at!.slice(0, 10)})`);
  const out = [
    `Inbox (${s.inbox.length}):`,
    ...s.inbox.slice(0, 20).map((i) => `  - ${i.title}`),
    "Projects with no Area:",
    ...open.filter((c) => !c.folder_id).map(line),
    ...s.folders.map(area),
    "Upkeep due in the next 30 days:",
    ...upkeep,
    "Finished in the last 7 days:",
    ...done,
  ].join("\n");
  return out.slice(0, 60_000);
}

/** One line for each change in a Do it card. */
export function describeAction(a: AiAction, s: Pick<Store, "cards" | "items" | "todos">) {
  const card = (id: string) => s.cards.find((c) => c.id === id)?.title ?? "a project";
  switch (a.type) {
    case "add_inbox":
      return `Add to Inbox: ${a.title}`;
    case "add_project":
      return `New project${a.area ? ` in ${a.area}` : ""}: ${a.title}${a.steps?.length ? ` (${a.steps.length} step${a.steps.length === 1 ? "" : "s"})` : ""}${a.when_on ? `, when ${a.when_on}` : ""}${a.due_date ? `, due ${a.due_date}` : ""}`;
    case "add_steps":
      return `Add ${a.steps.length} step${a.steps.length === 1 ? "" : "s"} to ${card(a.project_id)}: ${a.steps.join(", ")}`;
    case "add_todo":
      return `New to-do in ${a.area}: ${a.title}${a.when_on ? `, when ${a.when_on}` : ""}`;
    case "set_when":
      return a.when_on ? `Plan ${card(a.project_id)} for ${a.when_on}` : `Clear the When day on ${card(a.project_id)}`;
    case "set_due":
      return a.due_date ? `Due date for ${card(a.project_id)}: ${a.due_date}` : `Clear the due date on ${card(a.project_id)}`;
    case "complete":
      return a.kind === "project"
        ? `Mark done: ${card(a.id)}`
        : a.kind === "step"
          ? `Check off step: ${s.items.find((i) => i.id === a.id)?.title ?? "a step"}`
          : `Check off to-do: ${s.todos.find((t) => t.id === a.id)?.title ?? "a to-do"}`;
  }
}

/** Runs the approved changes with the store's own actions. Returns an Undo, and how many ran. */
export function runActions(list: AiAction[], s: Store): { undo: () => void; count: number } {
  const undos: (() => void)[] = [];
  const area = (name?: string) => {
    const n = (name ?? "").trim().toLowerCase();
    return n ? s.folders.find((f) => f.name.toLowerCase() === n || f.id === name) ?? null : null;
  };
  let count = 0;
  for (const a of list) {
    if (a.type === "add_inbox") {
      const id = s.actions.addInbox(a.title, a.note ?? "", null, "ai");
      undos.push(() => s.actions.tossInbox(id));
      count++;
    } else if (a.type === "add_project") {
      const f = area(a.area);
      const id = s.actions.createCard(a.title, a.when_on || a.due_date ? "todo" : "someday", f?.id ?? null);
      if (a.notes || a.due_date) s.actions.updateCard(id, { ...(a.notes ? { notes: a.notes } : {}), ...(a.due_date ? { due_date: a.due_date } : {}) });
      if (a.when_on) s.actions.setWhen(id, { date: a.when_on });
      for (const step of a.steps ?? []) s.actions.createItem(id, null, step);
      undos.push(() => void s.actions.deleteCard(id));
      count++;
    } else if (a.type === "add_steps") {
      if (!s.cards.some((c) => c.id === a.project_id)) continue;
      const ids = a.steps.map((t) => s.actions.createItem(a.project_id, null, t));
      undos.push(() => ids.forEach((id) => void s.actions.deleteItem(id)));
      count++;
    } else if (a.type === "add_todo") {
      const f = area(a.area);
      if (!f) continue;
      const id = s.actions.createTodo(f.id, a.title, { when_on: a.when_on ?? null });
      undos.push(() => void s.actions.deleteTodo(id));
      count++;
    } else if (a.type === "set_when") {
      const c = s.cards.find((x) => x.id === a.project_id);
      if (!c) continue;
      const before = { status: c.status, position: c.position, when_on: c.when_on ?? null, when_evening: !!c.when_evening };
      s.actions.setWhen(c.id, { date: a.when_on });
      undos.push(() => s.actions.restoreWhen(c.id, before));
      count++;
    } else if (a.type === "set_due") {
      const c = s.cards.find((x) => x.id === a.project_id);
      if (!c) continue;
      const before = c.due_date;
      s.actions.updateCard(c.id, { due_date: a.due_date });
      undos.push(() => s.actions.updateCard(c.id, { due_date: before }));
      count++;
    } else if (a.type === "complete") {
      if (a.kind === "project") {
        const c = s.cards.find((x) => x.id === a.id);
        if (!c) continue;
        const status = c.status;
        s.actions.moveCard(c.id, "done");
        undos.push(() => s.actions.moveCard(c.id, status));
      } else if (a.kind === "step") {
        if (!s.items.some((i) => i.id === a.id)) continue;
        s.actions.updateItem(a.id, { done: true });
        undos.push(() => s.actions.updateItem(a.id, { done: false }));
      } else {
        if (!s.todos.some((t) => t.id === a.id)) continue;
        s.actions.updateTodo(a.id, { done: true });
        undos.push(() => s.actions.updateTodo(a.id, { done: false }));
      }
      count++;
    }
  }
  return { undo: () => undos.reverse().forEach((u) => u()), count };
}
