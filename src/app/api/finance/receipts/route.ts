import { createAdminClient } from "@/lib/supabase/admin";
import { financeClient, mountainToday } from "@/lib/finance-server";
import { budgetCategory } from "@/lib/finance-math";

// The home server's nightly receipt copy. Only the home server's
// key works here (Finance settings → Home server key). Plain text in and out, so the Unraid
// script needs nothing but curl.
//
// GET  /api/finance/receipts?key=…
//   copy<TAB>id<TAB>Year/Category/Date Store $Amount (id).jpg<TAB>download link   (new photos to copy)
//   check<TAB>id<TAB>…same path…                                                  (older than keep_months: confirm the copy)
// POST /api/finance/receipts?key=…   body lines: "copied <id> <path>" or "verified <id>"
//   copied:   marks the photo as copied to the home server.
//   verified: the home server has it, so Tagged deletes its own copy (the expense row stays).

export const dynamic = "force-dynamic";

type Row = { id: string; spent_on: string; store: string | null; amount: number | string; category: string; card_id: string | null; budget_category?: string | null; business?: boolean | null; business_name?: string | null };

// Safe for a file or folder name on the share: no slashes or odd characters.
const clean = (t: string) => t.replace(/[\\/:*?"<>|#%\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);

/**
 * Where a receipt photo goes on the home server: Year/Category/"Date Store $Amount (id).jpg",
 * like 2026/Home projects/2026-10-07 Sherwin-Williams $120.31 (a1b2c3d4).jpg. Business
 * write-offs get their own folder per year: 2026/Business - <name>/…
 */
function serverPath(e: Row, plan: { category: string }[]) {
  const year = e.spent_on.slice(0, 4);
  const category = e.business
    ? `Business - ${clean(e.business_name || "Write-offs") || "Write-offs"}`
    : clean(budgetCategory({ budget_category: e.budget_category ?? null, card_id: e.card_id, category: e.category }, plan as never)) || "Other";
  const name = [e.spent_on, clean(e.store || ""), `$${Number(e.amount).toFixed(2)}`].filter(Boolean).join(" ");
  return `${year}/${category}/${name} (${e.id.slice(0, 8)}).jpg`;
}

function keepCutoff(months: number) {
  const [y, m, d] = mountainToday().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 - months, d));
  return dt.toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  const who = await financeClient(request);
  if (!who?.server) return new Response("Not allowed.\n", { status: 401 });
  const db = createAdminClient();
  const [{ data: settings }, { data: plan }] = await Promise.all([db.from("fin_settings").select("keep_months").maybeSingle(), db.from("fin_plan").select("category")]);
  const cutoff = keepCutoff(settings?.keep_months ?? 12);
  const [pending, old, secret] = await Promise.all([
    db.from("expenses").select("*").not("receipt_path", "is", null).is("server_copied_at", null).is("receipt_removed_at", null).limit(500),
    db.from("expenses").select("id, spent_on, server_path").not("server_copied_at", "is", null).is("receipt_removed_at", null).lt("spent_on", cutoff).limit(500),
    // Private projects' receipts wait until the project is shared again, since the Receipts
    // share is for both of us. Before the private_projects migration this errors: none wait.
    db.from("cards").select("*").not("private_to", "is", null),
  ]);
  const waiting = new Set(secret.error ? [] : (secret.data ?? []).map((c) => c.id as string));
  if (pending.error || old.error) {
    console.error(pending.error ?? old.error);
    return new Response("Couldn't load.\n", { status: 500 });
  }
  const lines: string[] = [];
  const toCopy = (pending.data ?? []).filter((e) => !e.card_id || !waiting.has(e.card_id));
  const paths = toCopy.map((e) => e.receipt_path as string);
  if (paths.length) {
    const { data: signed } = await db.storage.from("photos").createSignedUrls(paths, 60 * 60);
    const url = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
    for (const e of toCopy) {
      const link = url.get(e.receipt_path as string);
      if (link) lines.push(["copy", e.id, serverPath(e as Row, plan ?? []), link].join("\t"));
    }
  }
  for (const e of old.data ?? []) if (e.server_path) lines.push(["check", e.id, e.server_path].join("\t"));
  return new Response(lines.join("\n") + (lines.length ? "\n" : ""), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const who = await financeClient(request);
  if (!who?.server) return new Response("Not allowed.\n", { status: 401 });
  const db = createAdminClient();
  const body = await request.text();
  const copied: string[] = [];
  const verified: string[] = [];
  const uuid = /^[0-9a-f-]{36}$/i;
  const paths = new Map<string, string>();
  for (const line of body.split(/\r?\n/)) {
    // "copied <id> <path…>" (the path the server saved it at) or "verified <id>".
    const [word, id, ...rest] = line.trim().split(" ");
    if (!id || !uuid.test(id)) continue;
    if (word === "copied") {
      copied.push(id);
      const path = rest.join(" ").trim();
      if (path && !path.includes("..")) paths.set(id, path);
    }
    if (word === "verified") verified.push(id);
  }
  const now = new Date().toISOString();
  let done = 0;
  if (copied.length) {
    for (const id of copied) {
      const path = paths.get(id);
      if (!path) continue;
      const { error } = await db.from("expenses").update({ server_copied_at: now, server_path: path }).eq("id", id);
      if (!error) done++;
    }
  }
  let removed = 0;
  if (verified.length) {
    const { data: settings } = await db.from("fin_settings").select("keep_months").maybeSingle();
    const cutoff = keepCutoff(settings?.keep_months ?? 12);
    // Only photos the home server already confirmed copying, and only once they're old enough.
    const { data: rows } = await db
      .from("expenses")
      .select("id, receipt_path")
      .in("id", verified)
      .not("server_copied_at", "is", null)
      .is("receipt_removed_at", null)
      .lt("spent_on", cutoff);
    for (const r of rows ?? []) {
      if (r.receipt_path) {
        const { error } = await db.storage.from("photos").remove([r.receipt_path]);
        if (error) {
          console.error(error);
          continue;
        }
      }
      const { error } = await db.from("expenses").update({ receipt_removed_at: now }).eq("id", r.id);
      if (!error) removed++;
    }
  }
  return new Response(`copied ${done}\nremoved ${removed}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
