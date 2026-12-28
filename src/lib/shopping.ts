// Plain file (no "use client"): money math and link checks for a card's shopping list.
import type { ShoppingItem } from "@/lib/types";

/** Total of every priced item, and what's left to buy (priced items not yet bought). */
export function shoppingTotals(items: ShoppingItem[]) {
  let totalCents = 0;
  let leftCents = 0;
  for (const i of items) {
    const cents = Math.round((i.price ?? 0) * 100);
    totalCents += cents;
    if (!i.bought) leftCents += cents;
  }
  return { total: totalCents / 100, left: leftCents / 100, itemsLeft: items.filter((i) => !i.bought).length };
}

/** "$12.50", or "$12" when there are no cents. */
export function money(n: number) {
  return `$${Number.isInteger(n) ? n.toLocaleString("en-US") : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** A typed price ("12", "$12.50") as dollars with cents; null when empty or not a number. */
export function parsePrice(text: string): number | null | "bad" {
  const t = text.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!t) return null;
  if (!/^\d*\.?\d{0,2}$/.test(t) || t === ".") return "bad";
  return Math.round(parseFloat(t) * 100) / 100;
}

/** Only https links are kept (the database checks too). A bare "amazon.com/x" gets https:// added. */
export function parseLink(text: string): string | null | "bad" {
  const t = text.trim();
  if (!t) return null;
  const url = /^https?:\/\//i.test(t) ? t : /^[a-z][a-z0-9+.-]*:/i.test(t) ? "" : `https://${t}`;
  if (!/^https:\/\/[^\s/]+\.[^\s/]+/i.test(url)) return "bad";
  return url;
}
