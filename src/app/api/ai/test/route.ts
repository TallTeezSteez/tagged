import { askProvider } from "@/lib/ai";
import { aiContext } from "@/lib/ai-server";

// Settings → AI → Test: one tiny question with the saved provider and key.
export const dynamic = "force-dynamic";

export async function POST() {
  const ctx = await aiContext();
  if (!ctx) return Response.json({ error: "Log in first." }, { status: 401 });
  if (ctx.provider === "ollama") return Response.json({ error: "Ollama is tested from your device." }, { status: 400 });
  if (!ctx.key) return Response.json({ error: "No key saved yet." }, { status: 400 });
  try {
    await askProvider({ provider: ctx.provider, model: ctx.model, key: ctx.key, system: 'Answer only with JSON: {"ok": true}', messages: [{ role: "user", content: "Test" }] });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: (e as Error).message.slice(0, 300) }, { status: 502 });
  }
}
