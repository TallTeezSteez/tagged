"use client";

// The Shopping section of an open Projects card: things to buy, each with an optional
// link and price, a total, and what's left to buy. Hidden until the shopping_items
// migration is applied (the card page checks `shoppingReady`).

import { useState } from "react";
import { ExternalIcon, LinkIcon, PencilIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { money, parseLink, parsePrice, shoppingTotals } from "@/lib/shopping";
import { shoppingFor, useStore } from "@/lib/store";
import type { ShoppingItem } from "@/lib/types";
import { DoneCircle, SectionLabel } from "./window";

export function ShoppingSection({ cardId }: { cardId: string }) {
  const { shopping, actions } = useStore();
  const items = shoppingFor(shopping, cardId);
  const { total, left, itemsLeft } = shoppingTotals(items);
  // The item whose name, link and price are being edited (one at a time).
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <section aria-label="Shopping">
      <SectionLabel count={items.length ? `${itemsLeft} left` : undefined}>Shopping</SectionLabel>
      <div className="bg-surface/30 border border-line-soft rounded-2xl px-3 pt-2 pb-3">
        {items.length > 0 && (
          <ul>
            {items.map((item) => (
              <li key={item.id} className="border-b border-line-soft last:border-b-0">
                {editing === item.id ? (
                  <ItemForm
                    initial={item}
                    submitLabel="Save"
                    onSubmit={(fields) => {
                      actions.updateShoppingItem(item.id, fields);
                      setEditing(null);
                    }}
                    onCancel={() => setEditing(null)}
                    onDelete={() => {
                      actions.deleteShoppingItem(item.id);
                      setEditing(null);
                    }}
                  />
                ) : (
                <div className="flex min-h-12 items-center gap-3 pl-1.5">
                  <DoneCircle
                    square
                    size={26}
                    done={item.bought}
                    label={item.bought ? `Unmark ${item.title}` : `Mark ${item.title} bought`}
                    onToggle={() => actions.updateShoppingItem(item.id, { bought: !item.bought })}
                  />
                  <button
                    type="button"
                    onClick={() => actions.updateShoppingItem(item.id, { bought: !item.bought })}
                    className="min-w-0 flex-1 self-stretch py-2.5 pl-1 text-left"
                  >
                    <span className={`block text-[16px] leading-snug ${item.bought ? "text-muted line-through" : "font-medium"}`}>
                      {item.title}
                    </span>
                  </button>
                  {item.price !== null && (
                    <span className={`shrink-0 text-[15px] font-semibold tabular-nums ${item.bought ? "text-muted" : ""}`}>
                      {money(item.price)}
                    </span>
                  )}
                  {item.link && (
                    <a
                      href={item.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open the link for ${item.title}`}
                      className="bg-surface/50 border border-line-soft flex size-9 shrink-0 items-center justify-center rounded-md text-accent"
                    >
                      <ExternalIcon className="size-4" />
                    </a>
                  )}
                  {!item.link && (
                    <button
                      type="button"
                      aria-label={`Add a link for ${item.title}`}
                      onClick={() => setEditing(item.id)}
                      className="bg-surface/50 border border-line-soft flex size-9 shrink-0 items-center justify-center rounded-md text-accent"
                    >
                      <LinkIcon className="size-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Edit ${item.title}`}
                    onClick={() => setEditing(item.id)}
                    className="bg-surface/50 border border-line-soft flex size-9 shrink-0 items-center justify-center rounded-md text-accent"
                  >
                    <PencilIcon className="size-4" />
                  </button>
                </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {items.length > 0 && (
          <dl className="mt-2 flex items-baseline justify-between gap-3 px-1 text-[14px]">
            <div className="flex gap-1.5">
              <dt className="text-muted">Total</dt>
              <dd className="font-semibold tabular-nums">{money(total)}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="text-muted">Left to buy</dt>
              <dd className="font-semibold tabular-nums">{money(left)}</dd>
            </div>
          </dl>
        )}

        <AddItem onAdd={(fields) => actions.createShoppingItem(cardId, fields)} />
      </div>
    </section>
  );
}

/** "+ Add item", which opens the item form: name, link, price. */
function AddItem({ onAdd }: { onAdd: (fields: { title: string; link: string | null; price: number | null }) => void }) {
  const [open, setOpen] = useState(false);
  // Bumped after each add so the form starts empty again.
  const [round, setRound] = useState(0);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="bg-accent hover:bg-accent-hover text-accent-ink mt-2.5 flex min-h-11 w-fit items-center gap-2 rounded-md px-5 text-[15px] font-semibold [&>svg]:size-4"
      >
        <PlusIcon /> Add item
      </button>
    );
  }
  return (
    <ItemForm
      key={round}
      submitLabel="Add"
      cancelLabel="Done"
      onSubmit={(fields) => {
        onAdd(fields);
        setRound((r) => r + 1);
      }}
      onCancel={() => setOpen(false)}
    />
  );
}

/** The item form: name, link (each item can have its own), and price. Used to add an item
 * and to edit one (with Delete). */
function ItemForm({
  initial,
  submitLabel,
  cancelLabel = "Cancel",
  onSubmit,
  onCancel,
  onDelete,
}: {
  initial?: Pick<ShoppingItem, "title" | "link" | "price">;
  submitLabel: string;
  cancelLabel?: string;
  onSubmit: (fields: { title: string; link: string | null; price: number | null }) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [link, setLink] = useState(initial?.link ?? "");
  const [price, setPrice] = useState(initial?.price != null ? String(initial.price) : "");
  const [error, setError] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsedLink = parseLink(link);
    const parsedPrice = parsePrice(price);
    if (!title.trim()) return setError("Give it a name.");
    if (parsedLink === "bad") return setError("The link needs to be a web address (https).");
    if (parsedPrice === "bad") return setError("Type the price as a number, like 12.50.");
    onSubmit({ title: title.trim(), link: parsedLink, price: parsedPrice });
  }

  const input = "bg-field border border-line rounded-lg px-4 py-3 text-base outline-none";
  return (
    <form onSubmit={submit} className="my-2.5 space-y-2">
      {/* Name and price share one line to save room; the link goes under them. */}
      <div className="flex gap-2">
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Item name"
          aria-label="Item name"
          enterKeyHint="next"
          className={`${input} min-w-0 flex-1`}
        />
        <input
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="$ Price"
          aria-label="Price in dollars (optional)"
          inputMode="decimal"
          className={`${input} w-28 shrink-0`}
        />
      </div>
      <input
        value={link}
        onChange={(e) => setLink(e.target.value)}
        placeholder="Link to buy it (optional)"
        aria-label="Link"
        type="url"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        className={`${input} w-full`}
      />
      {error && <p role="alert" className="px-1 text-[13px] font-semibold text-err">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="bg-accent hover:bg-accent-hover text-accent-ink flex min-h-11 items-center rounded-md px-5 text-[15px] font-semibold">
          {submitLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="bg-surface/50 border border-line-soft flex min-h-11 items-center rounded-md px-5 text-[15px] font-semibold text-ink"
        >
          {cancelLabel}
        </button>
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="bg-surface/50 border border-line-soft ml-auto flex min-h-11 items-center gap-2 rounded-md px-5 text-[15px] font-semibold text-err [&>svg]:size-4"
          >
            <TrashIcon /> Delete
          </button>
        )}
      </div>
    </form>
  );
}
