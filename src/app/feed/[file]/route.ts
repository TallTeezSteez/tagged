import { createHash } from "node:crypto";
import { readCache, setCache } from "@/backend/db";
import { createOpenClient } from "@/lib/supabase/admin";
import { buildFeed, type FeedEvent } from "@/lib/ics";
import type { TaggedEvent } from "@/lib/types";

// The private calendar subscription: /feed/<secret token>.ics
// No login (calendar apps can't log in); the long token is the key.
export async function GET(request: Request, ctx: RouteContext<"/feed/[file]">) {
  const { file } = await ctx.params;
  const token = file.replace(/\.ics$/i, "");
  const origin = new URL(request.url).origin;

  // Calendar apps ask all day long. When nothing in Tagged changed since the last time (and it's still the same day),
  // they get the same answer without waking the database.
  const [stamp, key] = [await readCache<string>("stamp"), `feed-${createHash("sha256").update(`${origin} ${token}`).digest("hex")}`];
  const as = `${stamp ?? "0"} ${new Date().toISOString().slice(0, 10)}`;
  const last = await readCache<{ as: string; body: string }>(key);
  if (last && last.as === as) return calendar(last.body);

  const supabase = createOpenClient();
  const [items, events] = await Promise.all([
    supabase.rpc("calendar_feed_events", { feed_token: token }),
    supabase.rpc("calendar_feed_tagged_events", { feed_token: token }),
  ]);
  if (items.error) return new Response("Not found", { status: 404 });
  if (events.error) console.error("Feed events failed", events.error);

  const body = buildFeed(items.data as FeedEvent[], (events.data ?? []) as TaggedEvent[], origin);
  if (!events.error) await setCache(key, { as, body }, 86_400);
  return calendar(body);
}

const calendar = (body: string) =>
  new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="tagged.ics"',
      "Cache-Control": "private, max-age=300",
    },
  });
