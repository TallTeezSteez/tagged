"use client";

// A small green $ on a project or step row that still has things to buy (2026-10-23, the owner's
// pick), sitting with the Today ★. A project counts its whole shopping list; a step (`itemId`)
// only the things on it.
import { shoppingFor, useStore } from "@/lib/store";

/** The green $ before a title: the same size next to the ★ on every row. */
export const BUY_MARK = "mr-0.5 shrink-0 text-[15px] leading-none font-semibold text-ok lg:text-[14px]";

export function BuyMark({ cardId, itemId }: { cardId: string; itemId?: string }) {
  const { shopping, shoppingReady } = useStore();
  if (!shoppingReady) return null;
  const left = shoppingFor(shopping, cardId).filter((i) => !i.bought && (itemId === undefined || i.item_id === itemId)).length;
  if (!left) return null;
  return (
    <span className={BUY_MARK} title={`${left} to buy`} aria-label={`${left} to buy`}>
      $
    </span>
  );
}
