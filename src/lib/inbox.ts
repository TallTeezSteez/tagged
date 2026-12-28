// Inbox helpers: which project an Inbox item most likely belongs to,
// worked out in the app by matching words, with no new data.
import type { Card, InboxItem, Item } from "./types";

const STOP = new Set(
  "the and for with from that this your you are was were have has had not but all any can our out get got buy new about into just more some what when where which who why how its it's".split(
    " ",
  ),
);

function words(text: string) {
  return text
    .toLowerCase()
    .replace(/https?:\/\/(www\.)?/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w))
    .map((w) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w));
}

/** Active projects ranked by how many of the item's words show up in their title (counts
 *  most) and steps. Only projects with at least one match are returned, best first. */
export function bestGuesses<C extends Pick<Card, "id" | "title"> & { status: string }>(
  item: Pick<InboxItem, "title" | "note" | "url">,
  cards: C[],
  items: Pick<Item, "card_id" | "title">[],
  max = 2,
) {
  const want = new Set(words(`${item.title} ${item.note} ${item.url ?? ""}`));
  if (!want.size) return [];
  const scored = cards.map((c) => {
    let score = 0;
    for (const w of new Set(words(c.title))) if (want.has(w)) score += 3;
    const stepWords = new Set(words(items.filter((i) => i.card_id === c.id).map((i) => i.title).join(" ")));
    for (const w of stepWords) if (want.has(w)) score += 1;
    return { card: c, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || (b.card.status === "doing" ? 1 : 0) - (a.card.status === "doing" ? 1 : 0))
    .slice(0, max)
    .map((s) => s.card);
}

/** "homedepot.com" from a link, or null. */
export function domainOf(url: string | null) {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}
