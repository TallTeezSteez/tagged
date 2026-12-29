# Reminders: the 5-minute knock

Reminders, the daily "due today" alert and tidying away finished projects happen when something knocks on `/api/tick`. Knocking takes
no key: it sends only what is due anyway, once. Most knocks do nothing and leave the database asleep.

Anything that can send a request every 5 minutes works. The free way with Neon is a small function with a timer:

1. Neon > your project > **Functions** > new function `tick`, with this as `index.mjs`:

   ```js
   export default {
     async fetch() {
       const r = await fetch("https://your-tagged.vercel.app/api/tick", { method: "POST" });
       return new Response(r.ok ? "ok" : "failed", { status: r.ok ? 200 : 500 });
     },
   };
   ```
2. Give it a trigger: **Schedule**, `*/5 * * * *`.

At home, a cron line does the same: `*/5 * * * * curl -fsS -X POST https://your-tagged.example/api/tick`.
