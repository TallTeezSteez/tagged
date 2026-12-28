import { createClient } from "@supabase/supabase-js";
import { buildFeed, type FeedEvent } from "@/lib/ics";
import type { TaggedEvent } from "@/lib/types";

// The private calendar subscription: /feed/<secret token>.ics
// No login (calendar apps can't log in); the long token is the key.
export async function GET(request: Request, ctx: RouteContext<"/feed/[file]">) {
  const { file } = await ctx.params;
  const token = file.replace(/\.ics$/i, "");

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } },
  );
  const [items, events] = await Promise.all([
    supabase.rpc("calendar_feed_events", { feed_token: token }),
    supabase.rpc("calendar_feed_tagged_events", { feed_token: token }),
  ]);
  if (items.error) return new Response("Not found", { status: 404 });
  if (events.error) console.error("Feed events failed", events.error);

  const body = buildFeed(
    items.data as FeedEvent[],
    (events.data ?? []) as TaggedEvent[],
    new URL(request.url).origin,
  );
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="tagged.ics"',
      "Cache-Control": "private, max-age=300",
    },
  });
}
