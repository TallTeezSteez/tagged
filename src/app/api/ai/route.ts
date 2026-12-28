import { askProvider, parseReply, systemPrompt, type AiMessage } from "@/lib/ai";
import { aiContext } from "@/lib/ai-server";

// The AI Assistant's server side: asks Gemini, Claude or OpenAI with the
// person's own saved key (never sent to the browser) and returns { reply, actions }.
// Ollama runs on your own network, so the AI page asks it straight from the browser instead.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const ctx = await aiContext();
  if (!ctx) return Response.json({ error: "Log in first." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { messages?: AiMessage[]; snapshot?: string; today?: string } | null;
  const messages = (body?.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-20)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }));
  if (!messages.length) return Response.json({ error: "Nothing to send." }, { status: 400 });
  if (ctx.provider === "ollama") return Response.json({ error: "Ollama is asked from your device." }, { status: 400 });
  if (!ctx.key) return Response.json({ error: "No key saved yet. Add one in Settings → AI." }, { status: 400 });
  const today = /^\d{4}-\d{2}-\d{2}$/.test(body?.today ?? "") ? body!.today! : new Date().toISOString().slice(0, 10);
  try {
    const text = await askProvider({
      provider: ctx.provider,
      model: ctx.model,
      key: ctx.key,
      system: systemPrompt(today, String(body?.snapshot ?? "").slice(0, 60_000)),
      messages,
    });
    return Response.json(parseReply(text));
  } catch (e) {
    return Response.json({ error: (e as Error).message.slice(0, 300) }, { status: 502 });
  }
}
