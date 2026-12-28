import { createAdminClient } from "@/lib/supabase/admin";
import { financeClient } from "@/lib/finance-server";

// The home server's nightly photo backup (docs/photo-backup.md): every file in the private
// `photos` bucket (card, step and recipe photos, attachments, Home Info plates, backgrounds and
// receipts), so they have a copy at home like the database does. Only the home server's key works
// (the same one as Finance: Finance settings → Home server key). Plain text, so the Unraid script
// needs nothing but curl. It only lists; nothing in Tagged changes.
//
// GET /api/backup/photos?key=…
//   path<TAB>size in bytes<TAB>download link (good for an hour)

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Entry = { name: string; id: string | null; metadata: { size?: number } | null };

export async function GET(request: Request) {
  const who = await financeClient(request);
  if (!who?.server) return new Response("Not allowed.", { status: 401 });
  const bucket = createAdminClient().storage.from("photos");

  // Walk the bucket: list() shows one folder at a time (folders have no id).
  const files: { path: string; size: number }[] = [];
  const folders = [""];
  while (folders.length) {
    const prefix = folders.shift()!;
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await bucket.list(prefix, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
      if (error) return new Response(`Couldn't list ${prefix || "the bucket"}: ${error.message}`, { status: 500 });
      for (const e of (data ?? []) as Entry[]) {
        const path = prefix ? `${prefix}/${e.name}` : e.name;
        if (e.id === null) folders.push(path);
        else if (e.name !== ".emptyFolderPlaceholder") files.push({ path, size: e.metadata?.size ?? 0 });
      }
      if ((data ?? []).length < 1000) break;
    }
  }

  const lines: string[] = [];
  for (let i = 0; i < files.length; i += 200) {
    const batch = files.slice(i, i + 200);
    const { data, error } = await bucket.createSignedUrls(batch.map((f) => f.path), 3600);
    if (error) return new Response(`Couldn't sign links: ${error.message}`, { status: 500 });
    for (const [n, f] of batch.entries()) {
      const link = data?.[n]?.signedUrl;
      if (link) lines.push(`${f.path}\t${f.size}\t${link}`);
    }
  }
  return new Response(lines.join("\n") + (lines.length ? "\n" : ""), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
