import { RECORDING_PROMPT } from "@/lib/ai";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Recording Summary: a voice recording from the AI page goes to Gemini (the one that hears
// audio, with your own key) and comes back as a title, a short summary and to-dos.
// The recording isn't kept anywhere.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BYTES = 15 * 1024 * 1024;

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub as string | undefined;
  if (!uid) return Response.json({ error: "Log in first." }, { status: 401 });
  const key = (await createAdminClient().rpc("ai_key_for", { p_user: uid, p_provider: "gemini" })).data as string | null;
  if (!key) return Response.json({ error: "Recording Summary needs a Gemini key (free). Add one in Settings → AI." }, { status: 400 });
  const type = (request.headers.get("content-type") ?? "audio/webm").split(";")[0];
  if (!/^audio\//.test(type)) return Response.json({ error: "That isn't a recording." }, { status: 400 });
  const audio = Buffer.from(await request.arrayBuffer());
  if (!audio.length) return Response.json({ error: "The recording was empty." }, { status: 400 });
  if (audio.length > MAX_BYTES) return Response.json({ error: "That recording is too long (about 15 minutes at most)." }, { status: 413 });
  const { data: s } = await supabase.from("ai_settings").select("provider,model").eq("user_id", uid).maybeSingle();
  const model = s?.provider === "gemini" && s.model ? s.model : "gemini-flash-latest";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: RECORDING_PROMPT }, { inline_data: { mime_type: type, data: audio.toString("base64") } }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.3 },
    }),
  });
  const out = await res.json().catch(() => null);
  if (!res.ok) return Response.json({ error: out?.error?.message ?? `Gemini said ${res.status}` }, { status: 502 });
  const text = (out?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  try {
    const j = JSON.parse(text) as { title?: unknown; summary?: unknown; todos?: unknown };
    return Response.json({
      title: typeof j.title === "string" ? j.title.slice(0, 200) : "Recording",
      summary: typeof j.summary === "string" ? j.summary.slice(0, 8000) : "",
      todos: Array.isArray(j.todos) ? j.todos.filter((t): t is string => typeof t === "string").map((t) => t.slice(0, 300)).slice(0, 30) : [],
    });
  } catch {
    return Response.json({ title: "Recording", summary: text.slice(0, 8000), todos: [] });
  }
}
