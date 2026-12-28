"use client";

// The right-click menu on a computer, like Things': right-click a
// project, step or Area to-do row for When, Move, Categories, Deadline, Complete, Repeat,
// Get Info, Duplicate, Convert to Project, Delete, Remove From Area, Show in Area / Project,
// Share and Archive. One host for the whole app (mounted in the app shell); a row calls
// `useRowMenu()(e, target)` from its onContextMenu. On a phone or tablet the browser's own
// long-press stays as it is.
import { useSelected } from "@/lib/selection";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RepeatSheet } from "@/components/card/repeat";
import { DateSheet } from "@/components/date-sheet";
import { FolderSheet } from "@/components/folder-sheet";
import { CategoriesSheet } from "@/components/project/categories";
import { StepWhenSheet, TodoWhenSheet, WhenSheet } from "@/components/project/when";
import { useUndoToast } from "@/components/undo-toast";
import { useMode } from "@/lib/mode";
import { useStore } from "@/lib/store";

export type RowTarget = { kind: "project" | "todo" | "step"; id: string; onOpen?: () => void };
/** Not a project, step or to-do:
 *  - an Upkeep item, a chore or an Inbox capture row;
 *  - the right pane (or a project's own page): what's open there decides the menu (New Step,
 *    Heading, To buy, Notes, Link… for a project; Sub-task, Notes, To buy, Photo, File… for a
 *    to-do or step; Notes and Done Today for Upkeep), read from the pane itself;
 *  - anywhere else: New To-Do, New Project, New Area, New Chore, New Maintenance Item…, with
 *    "in this Area" versions inside an Area and Work's own in Work mode. */
type OtherTarget =
  | { kind: "maint" | "chore" | "capture"; id: string }
  | { kind: "pane"; el: HTMLElement; pane: string | null }
  | { kind: "page" };
type Target = RowTarget | OtherTarget;
const isRow = (t: Target): t is RowTarget => t.kind === "project" || t.kind === "todo" || t.kind === "step";

/** What a link or marked row points at: a project, step, to-do, Upkeep item, chore or capture. */
function targetOf(el: Element): Target | null {
  const hit = el.closest<HTMLElement>("[data-row-menu], a[href^='/']");
  if (!hit) return null;
  if (hit.dataset.rowMenu) {
    const [kind, id] = hit.dataset.rowMenu.split(":");
    if (!id) return null;
    if (kind === "project" || kind === "todo" || kind === "step") return { kind, id };
    if (kind === "maint" || kind === "chore" || kind === "capture") return { kind, id };
    return null;
  }
  const href = hit.getAttribute("href") ?? "";
  const m = href.match(/^\/projects\/([^/?#]+)(?:\/steps\/([^/?#]+))?/);
  if (m) return m[2] ? { kind: "step", id: m[2] } : { kind: "project", id: m[1] };
  const mt = href.match(/^\/maintenance\/([^/?#]+)/);
  if (mt && mt[1] !== "new") return { kind: "maint", id: mt[1] };
  // The menu's project rows and Upcoming's chores link to a list with ?pane=…
  const pane = new URL(href, "http://x").searchParams.get("pane");
  if (pane) return paneTarget(pane);
  return null;
}
function paneTarget(pane: string): Target | null {
  const [kind, id] = pane.includes(":") ? pane.split(":") : ["project", pane];
  if (!id) return null;
  if (kind === "project" || kind === "todo" || kind === "step") return { kind, id };
  if (kind === "maint" || kind === "chore") return { kind, id };
  if (kind === "in") return { kind: "capture", id };
  return null;
}
type Item = { label: string; onClick: () => void; divider?: boolean; danger?: boolean; disabled?: boolean };

/** Things' keyboard shortcuts for the menu's items (shown on the right, and pressed on the row
 *  picked out by one tap). `code` is the key, `shift` whether ⇧ is held with ⌘ (or Ctrl). */
type Key = { code: string; shift?: boolean; mod?: boolean; text: string };
function keyFor(label: string): Key | null {
  if (label === "When…") return { code: "KeyS", mod: true, text: "⌘S" };
  if (label === "Move…") return { code: "KeyM", mod: true, shift: true, text: "⇧⌘M" };
  if (label === "Categories…") return { code: "KeyT", mod: true, shift: true, text: "⇧⌘T" };
  if (label.endsWith("Deadline…")) return { code: "KeyD", mod: true, shift: true, text: "⇧⌘D" };
  if (label === "Complete" || label === "Mark Not Done") return { code: "KeyK", mod: true, text: "⌘K" };
  if (label === "Repeat…") return { code: "KeyR", mod: true, shift: true, text: "⇧⌘R" };
  if (label.startsWith("Duplicate")) return { code: "KeyD", mod: true, text: "⌘D" };
  if (label.startsWith("Show in")) return { code: "KeyL", mod: true, text: "⌘L" };
  if (label.startsWith("Delete")) return { code: "Backspace", text: "⌫" };
  return null;
}

const RowMenuContext = createContext<(e: React.MouseEvent, target: RowTarget) => void>(() => {});

export const useRowMenu = () => useContext(RowMenuContext);

export function RowMenuProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { cards, items, todos, folders, maintenance, inbox, categoriesReady, privateReady, todosReady, shoppingReady, expensesReady, actions } = useStore();
  const { mode } = useMode();
  const [open, setOpen] = useState<{ x: number; y: number; target: Target } | null>(null);
  const [sheet, setSheet] = useState<{ kind: "when" | "move" | "categories" | "due" | "repeat"; target: RowTarget } | null>(null);
  const [toastEl, showToast] = useUndoToast("bottom-20", "z-[80]");
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const openMenu = useCallback((e: React.MouseEvent, target: Target) => {
    // Only with a mouse or trackpad on a computer, like Things on the Mac.
    if (!window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches) return;
    e.preventDefault();
    e.stopPropagation();
    setPos(null);
    setOpen({ x: e.clientX, y: e.clientY, target });
  }, []);

  // Right-click anywhere on a computer: a row gets its own menu, the right pane gets what fits
  // what's open there, and everywhere else gets the New… menu. Text boxes, picked text and links
  // to other sites keep the browser's own menu (Copy, Paste, Copy Link).
  useEffect(() => {
    const onContext = (e: MouseEvent) => {
      if (!(e.target instanceof Element)) return;
      const el = e.target;
      if (el.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=menu], .menu, .toast, [data-menu-backdrop]")) return;
      if (window.getSelection()?.toString().trim()) return;
      const link = el.closest("a[href]");
      if (link && !link.getAttribute("href")?.startsWith("/")) return;
      let target = targetOf(el);
      if (!target) {
        const zone = el.closest<HTMLElement>('[data-ctx="pane"], [data-ctx="project"]');
        if (zone) {
          const project = zone.dataset.ctx === "project" ? zone : zone.querySelector<HTMLElement>("[data-ctx-project]");
          const url = new URL(window.location.href);
          const pane = project?.dataset.ctxProject ?? url.searchParams.get("pane") ?? (url.pathname.startsWith("/work") ? url.searchParams.get("c") : null);
          target = { kind: "pane", el: zone, pane };
        } else target = { kind: "page" };
      }
      openMenu(e as unknown as React.MouseEvent, target);
    };
    document.addEventListener("contextmenu", onContext);
    return () => document.removeEventListener("contextmenu", onContext);
  }, [openMenu]);

  // The same items from the keyboard, on the row picked out by one tap (Things' Items menu).
  const selected = useSelected();
  const itemsRef = useRef<(t: Target) => Item[]>(() => []);
  useEffect(() => {
    if (!selected || !window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      const mod = e.metaKey || e.ctrlKey;
      const code = e.code === "Delete" ? "Backspace" : e.code;
      const hit = itemsRef.current(selected).find((it) => {
        const k = keyFor(it.label);
        return k && k.code === code && !!k.mod === mod && !!k.shift === e.shiftKey;
      });
      if (!hit) return;
      e.preventDefault();
      hit.onClick();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  // Kept on the screen: flipped up or left when there isn't room at the pointer.
  useEffect(() => {
    if (!open || !menu.current) return;
    const r = menu.current.getBoundingClientRect();
    const left = open.x + r.width + 8 > window.innerWidth ? Math.max(8, open.x - r.width) : open.x;
    const top = open.y + r.height + 8 > window.innerHeight ? Math.max(8, open.y - r.height) : open.y;
    setPos({ left, top });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        // Escape closes just the menu, not the card or pane behind it.
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      setOpen(null);
    };
    window.addEventListener("keydown", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("keydown", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open]);

  // The phone's share sheet where there is one, else copied.
  const share = async (title: string, text: string) => {
    try {
      if (navigator.share) await navigator.share({ title, text });
      else {
        await navigator.clipboard.writeText(text);
        showToast("Copied", () => {});
      }
    } catch {
      // Closed the share sheet.
    }
  };
  // A project's steps copied onto another project, headings and sub-tasks kept in order.
  const copySteps = (fromId: string, toId: string) => {
    const ids = new Map<string, string>();
    const steps = items.filter((x) => x.card_id === fromId).sort((a, b) => a.position - b.position);
    for (const top of steps.filter((x) => !x.parent_id)) {
      const id = actions.createItem(toId, null, top.title, !!top.is_heading, top.details);
      ids.set(top.id, id);
      if (top.done) actions.updateItem(id, { done: true });
    }
    for (const sub of steps.filter((x) => x.parent_id)) {
      const parent = ids.get(sub.parent_id!);
      if (!parent) continue;
      const id = actions.createItem(toId, parent, sub.title, false, sub.details);
      if (sub.done) actions.updateItem(id, { done: true });
    }
  };

  const go = (href: string) => () => router.push(href);
  // The page's own (hidden) toolbar buttons, so these do exactly what n and ⌥⌘N do there.
  const press = (name: string) => () =>
    [...document.querySelectorAll<HTMLElement>(`[data-shortcut="${name}"]`)].find((b) => b.getClientRects().length > 0)?.click();
  // Opens something in the right pane when the page has one, else on its own page.
  const openPane = (value: string, page: string) => () => {
    const url = new URL(window.location.href);
    if (url.pathname === "/projects" && document.querySelector('[data-ctx="pane"]')) {
      url.searchParams.set("pane", value);
      router.push(`${url.pathname}?${url.searchParams}`, { scroll: false });
    } else router.push(page);
  };

  /** New To-Do, New Project, New Area… for wherever the pointer is. */
  const createItems = (): Item[] => {
    const url = new URL(window.location.href);
    const path = url.pathname;
    if (path.startsWith("/work") || mode === "work") {
      const inArea = path.startsWith("/work") && url.searchParams.get("l") === "area" && !!url.searchParams.get("a");
      return [
        ...(inArea ? [{ label: "New To-Do in This Area", onClick: press("new") }, { label: "New Card in This Area", onClick: press("new-project") }] : []),
        { label: "New Card", divider: inArea, onClick: go("/work?new=1") },
        { label: "New to Inbox", onClick: go("/work?l=inbox&add=capture") },
        { label: "New Area", divider: true, onClick: go("/work?add=area") },
      ];
    }
    const onLists = path === "/projects";
    const area = onLists && url.searchParams.get("l") === "area" ? folders.find((f) => f.id === url.searchParams.get("f")) : undefined;
    const upkeep: Item[] = [
      { label: "New Chore", onClick: path === "/maintenance" && url.searchParams.get("view") === "chores" ? press("new") : go("/maintenance?view=chores&new=1") },
      { label: "New Maintenance Item", onClick: go("/maintenance/new") },
    ];
    const tasks: Item[] = [
      ...(area
        ? [
            ...(todosReady ? [{ label: `New To-Do in ${area.name}`, onClick: press("new") }] : []),
            { label: `New Project in ${area.name}`, onClick: press("new-project") },
          ]
        : []),
      {
        label: onLists && url.searchParams.get("l") === "inbox" ? "New to Inbox" : "New To-Do",
        divider: !!area,
        onClick: onLists && !area ? press("new") : go("/projects?l=inbox&add=capture"),
      },
      { label: "New Project", onClick: go("/projects?l=all&new=1") },
      ...(privateReady ? [{ label: "New Private Project", onClick: go("/projects?l=all&new=private") }] : []),
      { label: "New from Template", onClick: go(area ? `/projects?l=area&f=${area.id}&new=template` : "/projects?l=all&new=template") },
      { label: "New Area", divider: true, onClick: go("/projects?add=area") },
      { label: "New Filter", onClick: go("/projects?l=filter&new=filter") },
    ];
    // On Upkeep its own things come first.
    if (path.startsWith("/maintenance")) return [...upkeep, { ...tasks[0], divider: true }, ...tasks.slice(1)];
    return [...tasks, { ...upkeep[0], divider: true }, upkeep[1]];
  };

  /** What's open in the right pane (or a project's own page). Card panes are read from the
   *  pane itself, so the menu only offers what that card can do. */
  const paneItems = (el: HTMLElement, pane: string | null): Item[] => {
    const open = pane ? paneTarget(pane) : null;
    if (!open && !el.querySelector("[data-ctx-project]")) return createItems();
    if (open?.kind === "project") {
      const card = cards.find((c) => c.id === open.id);
      if (card) {
        const act = (action: string) => () => window.dispatchEvent(new CustomEvent("tagged:project-action", { detail: { id: card.id, action } }));
        const hasSteps = items.some((x) => x.card_id === card.id && !x.parent_id);
        return [
          { label: "New Step", onClick: act("step") },
          ...(expensesReady ? [{ label: "New Heading", onClick: act("heading") }] : []),
          ...(shoppingReady ? [{ label: "Something to Buy", onClick: act("buy") }] : []),
          { label: card.notes.trim() ? "Edit Notes" : "Add Notes", divider: true, onClick: act("notes") },
          { label: "Link…", onClick: act("links") },
          { label: "Add Photo", onClick: act("photo") },
          { label: "Add File", onClick: act("file") },
          ...(expensesReady ? [{ label: "Add Expense", onClick: act("expense") }] : []),
          ...("when_on" in card && card.status !== "done" ? [{ label: "When…", divider: true, onClick: act("when") }] : []),
          { label: card.due_date ? "Change Deadline…" : "Deadline…", divider: !("when_on" in card) || card.status === "done", onClick: act("due") },
          ...(categoriesReady ? [{ label: "Categories…", onClick: act("categories") }] : []),
          ...(hasSteps ? [{ label: "Select Steps", divider: true, onClick: act("select") }] : []),
        ];
      }
    }
    // A to-do, step, Upkeep item, chore, capture or Work card: press its own buttons.
    const find = (sel: string) => el.querySelector<HTMLElement>(sel);
    const byText = (re: RegExp) => [...el.querySelectorAll<HTMLElement>("button")].find((b) => re.test(b.textContent?.trim() ?? ""));
    const notes = find('[role="button"][aria-label^="Notes"]') ?? find('textarea[aria-label="Notes"]') ?? find("textarea");
    const photo = find('input[type="file"][accept="image/*"]');
    const file = find('input[type="file"]:not([accept="image/*"])');
    const out: Item[] = [];
    const add = (label: string, node: HTMLElement | null | undefined, divider = false) => {
      if (node) out.push({ label, divider, onClick: () => (node.tagName === "TEXTAREA" ? node.focus() : node.click()) });
    };
    add("Add Sub-task", find('[aria-label="Add sub-task"]'));
    add("Add Step", byText(/^\+?\s*Add step$/i));
    add("Something to Buy", find('[aria-label="Add something to buy"]'));
    add(notes && notes.textContent?.trim() && notes.textContent.trim() !== "Notes" ? "Edit Notes" : "Add Notes", notes, out.length > 0);
    add("Add Link", byText(/^\+?\s*Add link$/i));
    add("Add Photo", photo);
    add("Add File", file);
    add("Add Expense", find('[aria-label^="Add an expense"]'));
    add("When…", find('button[aria-label^="When"]'), true);
    add("Repeat…", find('button[aria-label="Repeat"]'));
    add("Convert to Project", byText(/^Convert to project$/i));
    if (open?.kind === "maint") {
      const m = maintenance.find((x) => x.id === open.id);
      if (m)
        out.push({
          label: "Done Today",
          divider: true,
          onClick: () => {
            const undo = actions.completeMaintenance(m.id);
            showToast(`${m.title} done`, undo);
          },
        });
    }
    // An Inbox capture: its own File to choices after Notes.
    if (open?.kind === "capture") out.push(...otherItems(open).filter((x) => x.label !== "Open" && x.label !== "New to Inbox"));
    return out.length ? out : createItems();
  };

  function otherItems(t: OtherTarget): Item[] {
    if (t.kind === "page") return createItems();
    if (t.kind === "pane") return paneItems(t.el, t.pane);
    if (t.kind === "maint") {
      const m = maintenance.find((x) => x.id === t.id);
      if (!m) return createItems();
      return [
        { label: "Open", onClick: openPane(`maint:${m.id}`, `/maintenance?view=maintenance&pane=maint:${m.id}`) },
        {
          label: "Done Today",
          onClick: () => {
            const undo = actions.completeMaintenance(m.id);
            showToast(`${m.title} done`, undo);
          },
        },
        { label: "Show in Upkeep", divider: true, onClick: go(`/maintenance?view=maintenance&pane=maint:${m.id}`) },
        { label: "New Maintenance Item", divider: true, onClick: go("/maintenance/new") },
        { label: "New Chore", onClick: go("/maintenance?view=chores&new=1") },
      ];
    }
    if (t.kind === "chore") {
      return [
        { label: "Open", onClick: openPane(`chore:${t.id}`, `/maintenance?view=chores&pane=chore:${t.id}`) },
        { label: "Show in Upkeep", onClick: go(`/maintenance?view=chores&pane=chore:${t.id}`) },
        { label: "New Chore", divider: true, onClick: go("/maintenance?view=chores&new=1") },
        { label: "New Maintenance Item", onClick: go("/maintenance/new") },
      ];
    }
    const it = inbox.find((x) => x.id === t.id);
    if (!it) return createItems();
    return [
      { label: "Open", onClick: openPane(`in:${it.id}`, `/projects?l=inbox&pane=in:${it.id}`) },
      {
        label: "Make It a Project",
        onClick: () => {
          const id = actions.inboxToCard(it.id, "todo");
          if (id) showToast(`${it.title} is a project now`, () => {
            void actions.deleteCard(id);
            actions.restoreInbox(it);
          });
        },
      },
      {
        label: "Send to Someday",
        onClick: () => {
          const id = actions.inboxToCard(it.id, "someday");
          if (id) showToast(`${it.title} sent to Someday`, () => {
            void actions.deleteCard(id);
            actions.restoreInbox(it);
          });
        },
      },
      {
        label: "Toss",
        divider: true,
        onClick: () => {
          actions.tossInbox(it.id);
          showToast(`${it.title} tossed`, () => actions.restoreInbox(it));
        },
      },
      { label: "New to Inbox", divider: true, onClick: go("/projects?l=inbox&add=capture") },
    ];
  }

  const menuItems = (t: Target): Item[] => {
    if (!isRow(t)) return otherItems(t);
    const sheetFor = (kind: "when" | "move" | "categories" | "due" | "repeat") => () => setSheet({ kind, target: t });
    if (t.kind === "project") {
      const card = cards.find((c) => c.id === t.id);
      if (!card) return [];
      const done = card.status === "done";
      const area = folders.find((f) => f.id === card.folder_id);
      return [
        ...("when_on" in card && !done ? [{ label: "When…", onClick: sheetFor("when") }] : []),
        { label: "Move…", onClick: sheetFor("move") },
        ...(categoriesReady ? [{ label: "Categories…", onClick: sheetFor("categories") }] : []),
        { label: card.due_date ? "Change Deadline…" : "Deadline…", onClick: sheetFor("due") },
        {
          label: done ? "Mark Not Done" : "Complete",
          onClick: () => {
            const was = card.status;
            actions.moveCard(card.id, done ? "todo" : "done");
            showToast(done ? `${card.title} back to Up Next` : `${card.title} done`, () => actions.moveCard(card.id, was));
          },
        },
        { label: "Repeat…", divider: true, onClick: sheetFor("repeat") },
        { label: "Get Info", onClick: t.onOpen ?? (() => router.push(`/projects/${card.id}`)) },
        {
          label: "Duplicate Project",
          onClick: () => {
            const id = actions.createCard(card.title, card.status === "done" ? "todo" : card.status, card.folder_id, card.assignee, true, card.private_to ?? null);
            actions.updateCard(id, { notes: card.notes, due_date: card.due_date, priority: card.priority, repeat_count: card.repeat_count ?? null, repeat_unit: card.repeat_unit ?? null });
            copySteps(card.id, id);
            showToast(`${card.title} duplicated`, () => actions.deleteCard(id));
          },
        },
        {
          label: "Delete Project",
          onClick: () => {
            if (confirm(`Delete "${card.title}"? Its steps, photos and files go too.`)) actions.deleteCard(card.id);
          },
        },
        ...(card.folder_id
          ? [
              {
                label: "Remove From Area",
                divider: true,
                onClick: () => {
                  const was = card.folder_id;
                  actions.updateCard(card.id, { folder_id: null });
                  showToast(`${card.title} removed from its Area`, () => actions.updateCard(card.id, { folder_id: was }));
                },
              },
            ]
          : []),
        ...(area ? [{ label: "Show in Area", divider: true, onClick: () => router.push(`/projects?l=area&f=${area.id}`) }] : []),
        {
          label: "Share…",
          divider: !area,
          onClick: () => {
            const open = items.filter((x) => x.card_id === card.id && !x.parent_id && !x.done && !x.is_heading).map((x) => `☐ ${x.title}`);
            void share(card.title, [card.title, card.notes.trim(), ...open].filter(Boolean).join("\n"));
          },
        },
        ...(done && !card.archived_at
          ? [
              {
                label: "Log Completed",
                onClick: () => {
                  actions.archiveCards([card.id]);
                  showToast(`${card.title} moved to the Archive`, () => actions.unarchiveCards([card.id]));
                },
              },
            ]
          : []),
      ];
    }
    if (t.kind === "todo") {
      const todo = todos.find((x) => x.id === t.id);
      if (!todo) return [];
      const areaHref = `/projects?l=area&f=${todo.folder_id}`;
      return [
        { label: "When…", onClick: sheetFor("when") },
        { label: "Move…", onClick: sheetFor("move") },
        {
          label: todo.done ? "Mark Not Done" : "Complete",
          onClick: () => {
            actions.updateTodo(todo.id, { done: !todo.done });
            showToast(todo.done ? `${todo.title} not done` : `${todo.title} done`, () => actions.updateTodo(todo.id, { done: todo.done }));
          },
        },
        { label: "Get Info", divider: true, onClick: t.onOpen ?? (() => router.push(areaHref)) },
        {
          label: "Duplicate To-Do",
          onClick: () => {
            const id = actions.createTodo(todo.folder_id, todo.title, { notes: todo.notes, when_on: todo.when_on });
            showToast(`${todo.title} duplicated`, () => actions.deleteTodo(id));
          },
        },
        {
          label: "Convert to Project…",
          onClick: () => {
            const id = actions.createCard(todo.title, "todo", todo.folder_id, null, true);
            if (todo.notes.trim()) actions.updateCard(id, { notes: todo.notes });
            void actions.deleteTodo(todo.id);
            router.push(`/projects/${id}`);
          },
        },
        {
          label: "Delete To-Do",
          onClick: () => {
            if (confirm(`Delete "${todo.title}"?`)) actions.deleteTodo(todo.id);
          },
        },
        { label: "Show in Area", divider: true, onClick: () => router.push(areaHref) },
        { label: "Share…", onClick: () => void share(todo.title, [todo.title, todo.notes.trim()].filter(Boolean).join("\n")) },
      ];
    }
    const step = items.find((x) => x.id === t.id);
    if (!step) return [];
    const project = cards.find((c) => c.id === step.card_id);
    return [
      ...("when_on" in step && !step.done ? [{ label: "When…", onClick: sheetFor("when") }] : []),
      {
        label: step.done ? "Mark Not Done" : "Complete",
        onClick: () => {
          actions.updateItem(step.id, { done: !step.done });
          showToast(step.done ? `${step.title} not done` : `${step.title} done`, () => actions.updateItem(step.id, { done: step.done }));
        },
      },
      { label: "Get Info", divider: true, onClick: t.onOpen ?? (() => router.push(`/projects/${step.card_id}/steps/${step.parent_id ?? step.id}`)) },
      {
        label: "Duplicate Step",
        onClick: () => {
          const id = actions.createItem(step.card_id, step.parent_id, step.title, !!step.is_heading, step.details);
          showToast(`${step.title} duplicated`, () => void actions.deleteItem(id));
        },
      },
      ...(!step.parent_id && !step.is_heading
        ? [
            {
              label: "Convert to Project…",
              onClick: () => {
                const id = actions.createCard(step.title, "todo", project?.folder_id ?? null, project?.assignee ?? null, true);
                if (step.details.trim()) actions.updateCard(id, { notes: step.details });
                const subs = items.filter((x) => x.parent_id === step.id).sort((a, b) => a.position - b.position);
                for (const sub of subs) {
                  const sid = actions.createItem(id, null, sub.title, false, sub.details);
                  if (sub.done) actions.updateItem(sid, { done: true });
                }
                void actions.deleteItem(step.id);
                router.push(`/projects/${id}`);
              },
            },
          ]
        : []),
      {
        label: "Delete Step",
        onClick: () => {
          if (confirm(`Delete "${step.title}"?`)) actions.deleteItem(step.id);
        },
      },
      ...(project ? [{ label: "Show in Project", divider: true, onClick: () => router.push(`/projects/${project.id}`) }] : []),
      { label: "Share…", divider: !project, onClick: () => void share(step.title, [step.title, step.details.trim()].filter(Boolean).join("\n")) },
    ];
  };

  // The keyboard reads the latest items (kept up to date after each draw).
  useEffect(() => {
    itemsRef.current = menuItems;
  });

  const sheetCard = sheet?.target.kind === "project" ? cards.find((c) => c.id === sheet.target.id) : undefined;
  const sheetTodo = sheet?.target.kind === "todo" ? todos.find((x) => x.id === sheet.target.id) : undefined;
  const sheetStep = sheet?.target.kind === "step" ? items.find((x) => x.id === sheet.target.id) : undefined;
  const closeSheet = () => setSheet(null);

  return (
    <RowMenuContext.Provider value={openMenu}>
      {children}
      {open &&
        createPortal(
          <>
            <button
              type="button"
              aria-label="Close menu"
              data-menu-backdrop
              tabIndex={-1}
              className="bare fixed inset-0 z-[59] cursor-default"
              onClick={() => setOpen(null)}
              onContextMenu={(e) => {
                e.preventDefault();
                setOpen(null);
              }}
            />
            <div
              ref={menu}
              role="menu"
              style={{ left: pos?.left ?? open.x, top: pos?.top ?? open.y, visibility: pos ? "visible" : "hidden" }}
              className="menu w-56"
            >
              {menuItems(open.target).map((it, i) => (
                <div key={`${i}-${it.label}`}>
                  {it.divider && i > 0 && <hr />}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(null);
                      it.onClick();
                    }}
                    className={it.danger ? "danger" : ""}
                  >
                    <span className="flex-1">{it.label}</span>
                    {keyFor(it.label) && <span className="hint">{keyFor(it.label)!.text}</span>}
                  </button>
                </div>
              ))}
            </div>
          </>,
          document.body,
        )}
      {sheet?.kind === "when" && sheetCard && <WhenSheet card={sheetCard} onClose={closeSheet} onDone={showToast} />}
      {sheet?.kind === "when" && sheetStep && <StepWhenSheet item={sheetStep} onClose={closeSheet} onDone={showToast} />}
      {sheet?.kind === "when" && sheetTodo && (
        <TodoWhenSheet todo={sheetTodo} onClose={closeSheet} onDone={showToast} />
      )}
      {sheet?.kind === "move" && sheetCard && (
        <FolderSheet
          value={sheetCard.folder_id}
          onClose={closeSheet}
          onSave={(folder_id) => {
            const was = sheetCard.folder_id;
            actions.updateCard(sheetCard.id, { folder_id });
            showToast("Moved", () => actions.updateCard(sheetCard.id, { folder_id: was }));
          }}
        />
      )}
      {sheet?.kind === "move" && sheetTodo && (
        <FolderSheet
          value={sheetTodo.folder_id}
          onClose={closeSheet}
          onSave={(folder_id) => {
            // A to-do always belongs to an Area.
            if (!folder_id) return;
            const was = sheetTodo.folder_id;
            actions.updateTodo(sheetTodo.id, { folder_id });
            showToast("Moved", () => actions.updateTodo(sheetTodo.id, { folder_id: was }));
          }}
        />
      )}
      {sheet?.kind === "categories" && sheetCard && <CategoriesSheet cardIds={[sheetCard.id]} onClose={closeSheet} />}
      {sheet?.kind === "due" && sheetCard && (
        <DateSheet value={sheetCard.due_date} onClose={closeSheet} onSave={(due_date) => actions.updateCard(sheetCard.id, { due_date })} />
      )}
      {sheet?.kind === "repeat" && sheetCard && (
        <RepeatSheet
          count={sheetCard.repeat_count ?? null}
          unit={sheetCard.repeat_unit ?? null}
          onClose={closeSheet}
          onSave={(repeat_count, repeat_unit) => actions.updateCard(sheetCard.id, { repeat_count, repeat_unit })}
        />
      )}
      {toastEl}
    </RowMenuContext.Provider>
  );
}
