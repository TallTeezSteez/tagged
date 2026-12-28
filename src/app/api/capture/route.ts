import tokens from "../../../../theme/tokens.json";
import { createClient } from "@supabase/supabase-js";

// Inbox capture. No login: the person's private capture key
// (Settings → Capture) is the key, and the database checks it (capture_inbox).
//
// POST (iPhone Shortcut): JSON or form fields key, title, note, url, source.
// GET (Brave bookmark button): the same as query parameters; answers with a tiny page.
// to=work (the owner only) saves to the Work Inbox instead (capture_work_inbox).

type Fields = { key: string; title: string; note: string; url: string; source: string; to: string };

function pick(get: (k: string) => string | null | undefined): Fields {
  const s = (k: string) => (get(k) ?? "").toString();
  return { key: s("key"), title: s("title"), note: s("note"), url: s("url"), source: s("source"), to: s("to") };
}

async function save(f: Fields) {
  if (!f.key) return { ok: false, status: 401, message: "Missing capture key." };
  if (!f.title.trim() && !f.url.trim()) return { ok: false, status: 400, message: "Nothing to save." };
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } },
  );
  const work = f.to === "work";
  const { error } = work
    ? await supabase.rpc("capture_work_inbox", { capture_key: f.key, p_title: f.title, p_note: f.note, p_url: f.url || null })
    : await supabase.rpc("capture_inbox", {
        capture_key: f.key,
        p_title: f.title,
        p_note: f.note,
        p_url: f.url || null,
        p_source: f.source || "iphone",
      });
  if (error) {
    const bad = error.code === "28000";
    if (!bad) console.error("Capture failed", error);
    return { ok: false, status: bad ? 401 : 500, message: bad ? "That capture key isn't right. Copy it again from Settings." : "Couldn't save. Try again." };
  }
  return { ok: true, status: 200, message: work ? "Saved to your Work Inbox." : "Saved to your Tagged Inbox." };
}

export async function POST(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  let fields: Fields;
  if (type.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const url = new URL(request.url);
    // The email worker keeps the key and source in the link and sends the rest as JSON.
    fields = pick((k) => (body[k] == null ? url.searchParams.get(k) : String(body[k])));
  } else {
    const form = await request.formData().catch(() => null);
    const url = new URL(request.url);
    fields = pick((k) => (form?.get(k) as string | null) ?? url.searchParams.get(k));
  }
  const result = await save(fields);
  return Response.json({ ok: result.ok, message: result.message }, { status: result.status });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const result = await save(pick((k) => params.get(k)));
  const t = tokens.mocha;
  const color = result.ok ? t.ok : t.err;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tagged</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font:600 18px system-ui,sans-serif;background:${t.panel};color:${t.ink}}p{padding:24px;text-align:center}b{color:${color}}</style>
<script>${result.ok ? "setTimeout(function(){history.length>1?history.back():window.close()},1200)" : ""}</script></head>
<body><p><b>${result.ok ? "✓" : "✕"}</b> ${result.message}</p></body></html>`;
  return new Response(html, {
    status: result.status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
