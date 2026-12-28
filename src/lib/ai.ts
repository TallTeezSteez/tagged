import { NAME1, NAME2 } from "@/lib/people";
// The AI Assistant. Plain file, shared
// by the /api/ai route and the AI page, so no "use client" here.
//
// How it works: the page sends a short text picture of your board (only what your own login
// sees) and the chat to the server, which asks your chosen AI and gets back JSON:
// { reply, actions }. `actions` are changes it suggests; the page shows them in a "Do it" card
// and nothing changes until you press Do it (with Undo after).

export type AiProvider = "gemini" | "ollama" | "claude" | "openai";

export const PROVIDERS: { id: AiProvider; name: string; note: string; model: string; keyUrl?: string }[] = [
  { id: "gemini", name: "Gemini", note: "Free with a Google AI Studio key. Also reads voice recordings.", model: "gemini-flash-latest", keyUrl: "https://aistudio.google.com/apikey" },
  { id: "ollama", name: "Local (Ollama)", note: "Free. Runs on your own computer or home server; only works on a device that can reach it.", model: "llama3.2" },
  { id: "claude", name: "Claude", note: "Pay per use with your own Anthropic key.", model: "claude-haiku-5-5", keyUrl: "https://console.anthropic.com/settings/keys" },
  { id: "openai", name: "OpenAI", note: "Pay per use with your own OpenAI key.", model: "gpt-5-mini", keyUrl: "https://platform.openai.com/api-keys" },
];

/** Gemini's lighter free model, tried once when the chosen one is busy or slow. */
export const GEMINI_FALLBACK = "gemini-flash-lite-latest";
/** Each Gemini try's time limit (two tries fit under the server's 60 seconds). */
const GEMINI_TRY_MS = 25_000;
export const GEMINI_BUSY = "Gemini is busy right now (Google's servers, not your key). Try again in a few minutes.";

export const providerInfo =(p: AiProvider) => PROVIDERS.find((x) => x.id === p) ?? PROVIDERS[0];

/** A change the assistant suggests. Ids always come from the board picture it was sent. */
export type AiAction =
  | { type: "add_inbox"; title: string; note?: string }
  | { type: "add_project"; title: string; area?: string; notes?: string; steps?: string[]; due_date?: string; when_on?: string }
  | { type: "add_steps"; project_id: string; steps: string[] }
  | { type: "add_todo"; area: string; title: string; when_on?: string }
  | { type: "set_when"; project_id: string; when_on: string | null }
  | { type: "set_due"; project_id: string; due_date: string | null }
  | { type: "complete"; kind: "project" | "step" | "todo"; id: string };

export type AiMessage = { role: "user" | "assistant"; content: string };
export type AiReply = { reply: string; actions: AiAction[] };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function systemPrompt(today: string, snapshot: string) {
  return `You are the assistant inside Tagged, a private project board for ${NAME1} and ${NAME2}.
You help capture thoughts, plan the day, find things, organize lists and break projects into steps.
Today is ${today}. Words used in Tagged: "Areas" group projects; projects have steps; Areas also have to-dos;
"When" is the day someone plans to work on something; "due" is a deadline; Upkeep is recurring house, vehicle and pet care.
Never use the word "tag" for anything.

Here is what the person can see right now (ids in [brackets]):
${snapshot}

Answer ONLY with JSON: {"reply": string, "actions": array}.
- "reply": short, plain words, no markdown headings. Lists can use "- ".
- "actions": changes you suggest, or [] when none. The person must approve them, so suggest freely when asked to add, plan or organize. Never invent ids; use ids from the brackets above. Dates are YYYY-MM-DD.
  {"type":"add_inbox","title","note"?}
  {"type":"add_project","title","area"?: Area name,"notes"?,"steps"?: [string],"due_date"?,"when_on"?}
  {"type":"add_steps","project_id","steps":[string]}
  {"type":"add_todo","area": Area name,"title","when_on"?}
  {"type":"set_when","project_id","when_on": date or null}
  {"type":"set_due","project_id","due_date": date or null}
  {"type":"complete","kind":"project"|"step"|"todo","id"}`;
}

/** Turns what the AI sent back into a reply and only well-formed actions. */
export function parseReply(text: string): AiReply {
  let raw: unknown = null;
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "");
  try {
    raw = JSON.parse(trimmed);
  } catch {
    const m = trimmed.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        raw = JSON.parse(m[0]);
      } catch {
        // Not JSON at all: show it as the reply.
      }
    }
  }
  if (!raw || typeof raw !== "object") return { reply: text.trim(), actions: [] };
  const r = raw as { reply?: unknown; actions?: unknown };
  const str = (v: unknown, max = 500) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const date = (v: unknown) => (typeof v === "string" && DATE.test(v) ? v : undefined);
  const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => str(x)).filter((x): x is string => !!x).slice(0, 40) : []);
  const actions: AiAction[] = [];
  for (const a of Array.isArray(r.actions) ? r.actions.slice(0, 30) : []) {
    if (!a || typeof a !== "object") continue;
    const o = a as Record<string, unknown>;
    const title = str(o.title);
    switch (o.type) {
      case "add_inbox":
        if (title) actions.push({ type: "add_inbox", title, note: str(o.note, 5000) });
        break;
      case "add_project":
        if (title) actions.push({ type: "add_project", title, area: str(o.area), notes: str(o.notes, 5000), steps: list(o.steps), due_date: date(o.due_date), when_on: date(o.when_on) });
        break;
      case "add_steps":
        if (str(o.project_id) && list(o.steps).length) actions.push({ type: "add_steps", project_id: str(o.project_id)!, steps: list(o.steps) });
        break;
      case "add_todo":
        if (title && str(o.area)) actions.push({ type: "add_todo", area: str(o.area)!, title, when_on: date(o.when_on) });
        break;
      case "set_when":
        if (str(o.project_id)) actions.push({ type: "set_when", project_id: str(o.project_id)!, when_on: date(o.when_on) ?? null });
        break;
      case "set_due":
        if (str(o.project_id)) actions.push({ type: "set_due", project_id: str(o.project_id)!, due_date: date(o.due_date) ?? null });
        break;
      case "complete":
        if (str(o.id) && (o.kind === "project" || o.kind === "step" || o.kind === "todo")) actions.push({ type: "complete", kind: o.kind, id: str(o.id)! });
        break;
    }
  }
  return { reply: str(r.reply, 8000) ?? (actions.length ? "Here's what I'd change:" : "…"), actions };
}

/** Ask a provider. `system` + the chat; returns the raw text. Used by the server (and by the
 * browser for Ollama, which lives on your own network). */
export async function askProvider(opts: { provider: AiProvider; model: string; key?: string; ollamaUrl?: string; system: string; messages: AiMessage[] }): Promise<string> {
  const { provider, key, system, messages } = opts;
  const model = opts.model || providerInfo(provider).model;
  if (provider === "gemini") {
    // Google's free models are sometimes overloaded: then a request either comes back "busy"
    // (503 / 429) or just hangs. Each try gets a time limit, and a busy or slow model falls back
    // once to the lighter Flash-Lite, so the whole thing stays under the server's 60 seconds.
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
    });
    const models = [...new Set([model, GEMINI_FALLBACK])];
    for (let i = 0; i < models.length; i++) {
      const last = i === models.length - 1;
      let res: Response;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(models[i])}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key ?? "" },
          body,
          signal: AbortSignal.timeout(GEMINI_TRY_MS),
        });
      } catch (e) {
        const timedOut = (e as Error).name === "TimeoutError" || (e as Error).name === "AbortError";
        if (timedOut && !last) continue;
        throw new Error(timedOut ? GEMINI_BUSY : `Couldn't reach Gemini. ${(e as Error).message}`);
      }
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const busy = res.status === 503 || res.status === 429 || res.status === 500;
        if (busy && !last) continue;
        throw new Error(busy ? GEMINI_BUSY : (data?.error?.message ?? `Gemini said ${res.status}`));
      }
      return (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
    }
    throw new Error(GEMINI_BUSY);
  }
  if (provider === "claude") {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key ?? "", "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, max_tokens: 2000, system, messages }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error?.message ?? `Claude said ${res.status}`);
    return (data?.content ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  }
  if (provider === "openai") {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key ?? ""}` },
      body: JSON.stringify({ model, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, ...messages] }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error?.message ?? `OpenAI said ${res.status}`);
    return data?.choices?.[0]?.message?.content ?? "";
  }
  // Ollama, on your own computer or home server.
  const base = (opts.ollamaUrl || "http://localhost:11434").replace(/\/+$/, "");
  const res = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, stream: false, format: "json", messages: [{ role: "system", content: system }, ...messages] }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `Ollama said ${res.status}`);
  return data?.message?.content ?? "";
}

/** The prompt for a voice recording (Gemini only: it hears audio). */
export const RECORDING_PROMPT = `Listen to this recording (a meeting, a call, or someone thinking out loud).
Answer ONLY with JSON: {"title": short title, "summary": a short plain summary with "- " bullets, "todos": [short to-do lines, each starting with a verb]}.`;
