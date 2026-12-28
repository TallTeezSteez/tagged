"use client";

// An Area to-do opened in place, like a Things to-do, with the same options as a step card
//: the box and the title (type to rename), Notes, its sub-tasks,
// things to buy, photos and files once it has any, and the icons at the bottom right: When,
// Sub-task, To buy, Expense, Photo, File and Delete. Before the todo_extras migration only
// When and Delete show. Enter in the title, Escape or a tap outside closes it.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AddFileButton } from "@/components/card/files";
import { FormattedNotes } from "@/components/formatted-notes";
import { AddPhotoButton } from "@/components/photos";
import { RepeatIcon, RepeatSheet, repeatLabel } from "@/components/card/repeat";
import { Sheet } from "@/components/sheet";
import { useIsDesktop } from "@/components/card/window";
import { money, parseLink, parsePrice } from "@/lib/shopping";
import { attachmentsFor, photosFor, useStore } from "@/lib/store";
import type { Todo, TodoBuy } from "@/lib/types";
import { BoxCheck } from "./ios-checklist";
import { PhotosAndFiles } from "./project-page";
import { BinGlyph, CalendarGlyph, CameraGlyph, CartGlyph, ClipGlyph, ICON_BTN, IconButton, IconRow, ListGlyph, MoneyGlyph } from "./things-icons";
import { StepWhenTag } from "./when";

export function TodoCard({
  todo,
  onClose,
  onWhen,
  onToast,
  pane,
}: {
  todo: Todo;
  onClose: () => void;
  onWhen: () => void;
  onToast: (label: string, undo: () => void) => void;
  /** In the right pane on a computer (2026-11-12): big title, stays open, Convert to Project. */
  pane?: boolean;
}) {
  const router = useRouter();
  const { todoItems, todoBuys, todoExtrasReady, todoRepeatReady, photos, attachments, expensesReady, actions } = useStore();
  const [repeating, setRepeating] = useState(false);
  const desktop = useIsDesktop();
  const [title, setTitle] = useState(todo.title);
  const [buy, setBuy] = useState<TodoBuy | "new" | null>(null);
  const [adding, setAdding] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLInputElement>(null);

  const { folders } = useStore();
  const area = folders.find((f) => f.id === todo.folder_id);
  const subs = todoItems.filter((i) => i.todo_id === todo.id);
  const buys = todoBuys.filter((b) => b.todo_id === todo.id && !b.bought);
  const owner = { todo_id: todo.id };
  const hasFiles = todoExtrasReady && (photosFor(photos, owner).length > 0 || attachmentsFor(attachments, owner).length > 0);
  const busy = buy !== null;

  const saveTitle = () => {
    const t = title.trim();
    if (t && t !== todo.title) actions.updateTodo(todo.id, { title: t });
  };
  const close = () => {
    saveTitle();
    onClose();
  };

  // A tap outside closes it (not while its To buy sheet or a menu is open).
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (busy || pane) return;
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
  }, [busy, pane]);

  useEffect(() => {
    if (adding) addRef.current?.focus();
  }, [adding]);

  const addSub = (text: string) => {
    if (text.trim()) actions.createTodoItem(todo.id, text);
  };

  return (
    <div ref={root} data-no-drag className={pane ? "px-8 pt-[34px] pb-24" : "bg-surface border border-line-soft shadow-raised rounded-md my-2 px-3 pt-2.5 pb-2"}>
      {pane && (
        <p className="mb-2 pl-1 text-[13px] text-muted">
          To-do{area ? ` · ${area.emoji ? `${area.emoji} ` : ""}${area.name}` : ""}
        </p>
      )}
      <div className={`flex items-center gap-3 pl-1 ${pane ? "pr-20" : ""}`}>
        <BoxCheck
          label={todo.title}
          done={todo.done}
          onClick={() => {
            actions.updateTodo(todo.id, { done: !todo.done });
            if (!todo.done) onToast(`${todo.title} done`, () => actions.updateTodo(todo.id, { done: false }));
            onClose();
          }}
        />
        <input
          autoFocus={desktop && !pane}
          aria-label="To-do name"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (pane) {
                saveTitle();
                e.currentTarget.blur();
              } else close();
            }
          }}
          className={`bare min-w-0 flex-1 bg-transparent py-1 outline-none ${pane ? "text-[26px] font-semibold" : desktop ? "text-[15px]" : "text-[17px]"}`}
        />
        {todo.when_on && <StepWhenTag iso={todo.when_on} evening={!!todo.when_evening} />}
      </div>

      <div className="pl-[33px]">
        <FormattedNotes
          ariaLabel="Notes"
          value={todo.notes}
          placeholder="Notes"
          onSave={(notes) => actions.updateTodo(todo.id, { notes })}
          className="mt-1 min-h-6 text-[15px] leading-[21px]"
        />

        {(subs.length > 0 || adding) && (
          <ul className="mt-2 border-t border-line-soft pt-1">
            {subs.map((s) => (
              <li key={s.id} className="group flex min-h-9 items-center gap-2.5 border-b border-line-soft">
                <BoxCheck
                  label={s.title}
                  small
                  done={s.done}
                  onClick={() => {
                    actions.updateTodoItem(s.id, { done: !s.done });
                    if (!s.done) onToast(`Checked off “${s.title}”`, () => actions.updateTodoItem(s.id, { done: false }));
                  }}
                />
                <span className={`min-w-0 flex-1 truncate text-[15px] capitalize ${s.done ? "text-muted line-through" : ""}`}>{s.title}</span>
                <button
                  type="button"
                  aria-label={`Delete ${s.title}`}
                  onClick={() => actions.deleteTodoItem(s.id)}
                  className="px-1 text-[15px] text-muted opacity-60 hover:opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                >
                  ×
                </button>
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
                    actions.updateTodoBuy(b.id, { bought: true });
                    onToast(`Bought “${b.title}”`, () => actions.updateTodoBuy(b.id, { bought: false }));
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span className="text-warn [&_svg]:size-4">
                    <CartGlyph />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{b.title}</span>
                </button>
                {b.link && (
                  <a href={b.link} target="_blank" rel="noreferrer" className="text-[13px] font-semibold text-accent">
                    Open
                  </a>
                )}
                {b.price != null && <span className="font-semibold tabular-nums">{money(b.price)}</span>}
                <button type="button" onClick={() => setBuy(b)} className="text-[13px] font-semibold text-accent">
                  Edit
                </button>
              </li>
            ))}
          </ul>
        )}

        {hasFiles && (
          <div className="-mx-1.5 -mt-2">
            <PhotosAndFiles owner={owner} thumb={56} />
          </div>
        )}
        {fileError && <p role="alert" className="mt-2 text-[13px] font-semibold text-err">{fileError}</p>}
      </div>

      <IconRow className="mt-2">
        {!todo.done && (
          <IconButton label="When" active={!!todo.when_on || !!todo.someday} onClick={onWhen}>
            <CalendarGlyph />
          </IconButton>
        )}
        {todoRepeatReady && !todo.done && (
          <IconButton label={todo.repeat_count && todo.repeat_unit ? repeatLabel(todo.repeat_count, todo.repeat_unit) : "Repeat"} active={!!todo.repeat_count} onClick={() => setRepeating(true)}>
            <RepeatIcon className="size-[18px]" />
          </IconButton>
        )}
        {todoExtrasReady && (
          <>
            <IconButton label="Add sub-task" onClick={() => setAdding(true)}>
              <ListGlyph />
            </IconButton>
            <IconButton label="Add something to buy" onClick={() => setBuy("new")}>
              <CartGlyph />
            </IconButton>
            {expensesReady && (
              <IconButton
                label="Add an expense for this to-do"
                onClick={() =>
                  router.push(
                    `/finance/add?note=${encodeURIComponent(todo.title)}&todo=${todo.id}&back=${encodeURIComponent(`/projects?l=area&f=${todo.folder_id}`)}`,
                  )
                }
              >
                <MoneyGlyph />
              </IconButton>
            )}
            <AddPhotoButton owner={owner} className={ICON_BTN}>
              <CameraGlyph />
              <span className="sr-only">Add photo</span>
            </AddPhotoButton>
            <AddFileButton owner={owner} onError={setFileError} className={ICON_BTN}>
              <ClipGlyph />
              <span className="sr-only">Add file</span>
            </AddFileButton>
            <span className="mx-1 h-5 w-px bg-line-soft" aria-hidden />
          </>
        )}
        {pane && !todo.done && (
          <button
            type="button"
            onClick={() => {
              saveTitle();
              const id = actions.createCard(title.trim() || todo.title, "todo", todo.folder_id, null, true);
              if (todo.notes.trim()) actions.updateCard(id, { notes: todo.notes });
              for (const sub of subs.filter((x) => !x.done)) actions.createItem(id, null, sub.title);
              void actions.deleteTodo(todo.id);
              router.push(`/projects/${id}`);
            }}
            className="btn mr-1"
          >
            Convert to project
          </button>
        )}
        <IconButton
          label="Delete to-do"
          onClick={() => {
            if (!confirm(`Delete "${todo.title}"${subs.length || buys.length || hasFiles ? " and its sub-tasks, things to buy, photos and files" : ""}?`)) return;
            actions.deleteTodo(todo.id);
            onClose();
          }}
        >
          <BinGlyph />
        </IconButton>
      </IconRow>

      {buy && <TodoBuySheet todoId={todo.id} buy={buy === "new" ? null : buy} onClose={() => setBuy(null)} />}
      {repeating && (
        <RepeatSheet
          count={todo.repeat_count ?? null}
          unit={todo.repeat_unit ?? null}
          note="When it's checked off, the next one shows up on its next day, one repeat later."
          onClose={() => setRepeating(false)}
          onSave={(repeat_count, repeat_unit) => actions.updateTodo(todo.id, { repeat_count, repeat_unit })}
        />
      )}
    </div>
  );
}

/** Add something to buy for a to-do (keeps open for the next one), or edit one (with Delete). */
function TodoBuySheet({ todoId, buy, onClose }: { todoId: string; buy: TodoBuy | null; onClose: () => void }) {
  const { actions } = useStore();
  const [title, setTitle] = useState(buy?.title ?? "");
  const [price, setPrice] = useState(buy?.price != null ? buy.price.toFixed(2) : "");
  const [link, setLink] = useState(buy?.link ?? "");
  const [error, setError] = useState("");
  const [added, setAdded] = useState(0);
  const field = "w-full rounded-lg bg-well px-3.5 py-3 text-[16px] outline-none placeholder:text-muted";

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const p = parsePrice(price);
    const l = parseLink(link);
    if (p === "bad") return setError("Type the price as a number, like 24.99.");
    if (l === "bad") return setError("That link doesn't look right.");
    if (buy) {
      actions.updateTodoBuy(buy.id, { title: title.trim(), price: p, link: l });
      return onClose();
    }
    actions.createTodoBuy(todoId, { title: title.trim(), price: p, link: l });
    setTitle("");
    setPrice("");
    setLink("");
    setError("");
    setAdded((n) => n + 1);
  }

  return (
    <Sheet open onClose={onClose} title={buy ? "Edit item" : "Something to buy"}>
      <form onSubmit={save} className="flex flex-col gap-2.5 pt-2">
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What to buy" className={field} enterKeyHint="done" />
        <div className="flex gap-2">
          <input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="$ Price" inputMode="decimal" className={`${field} w-32 shrink-0`} />
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link (optional)" inputMode="url" autoCapitalize="off" className={field} />
        </div>
        {error && <p role="alert" className="text-[13px] font-semibold text-err">{error}</p>}
        <button type="submit" disabled={!title.trim()} className="bg-accent hover:bg-accent-hover text-accent-ink mt-1 min-h-[50px] rounded-md text-[17px] font-semibold">
          {buy ? "Save" : "Add"}
        </button>
        {buy && (
          <button
            type="button"
            onClick={() => {
              if (!confirm(`Delete "${buy.title}"?`)) return;
              actions.deleteTodoBuy(buy.id);
              onClose();
            }}
            className="min-h-11 rounded-pill bg-well text-[15px] font-semibold text-err"
          >
            Delete
          </button>
        )}
        {added > 0 && <p className="text-center text-[13px] text-muted">Added {added}. Type another, or close.</p>}
      </form>
    </Sheet>
  );
}
