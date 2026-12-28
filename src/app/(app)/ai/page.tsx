"use client";

// The AI Assistant. Chats on the left
// (New chat; folds away), the chat on the right. Empty, it's a big "Capture your thoughts or
// plans…" box with a mic and three quick buttons: Search my tasks, Summarize today, Plan my day,
// plus Record a summary (Gemini listens to a recording and pulls out the to-dos).
// Changes the AI suggests come in a "Do it" card: nothing changes until you press Do it, and
// Undo puts it all back. Settings → AI picks Gemini (free), Ollama, Claude or OpenAI.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackPill } from "@/components/ios";
import { ChevronLeft, MicIcon, PanelLeftIcon, PlusIcon, SendIcon, SparkleIcon, StopIcon, TrashIcon } from "@/components/icons";
import { useUndoToast } from "@/components/undo-toast";
import { askProvider, GEMINI_BUSY, parseReply, providerInfo, systemPrompt, type AiAction, type AiMessage, type AiProvider } from "@/lib/ai";
import { boardSnapshot, describeAction, runActions } from "@/lib/ai-client";
import { todayISO } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";

type Chat = { id: string; title: string; updated_at: string };
type Msg = { id: string; role: "user" | "assistant"; content: string; actions: AiAction[] | null; status: "proposed" | "done" | "cancelled" | null };
type Settings = { provider: AiProvider; model: string; ollama_url: string };

const QUICK = [
  { label: "Search my tasks", fill: "Find my tasks about " },
  { label: "Summarize today", send: "Summarize my day: what's late, due and planned for today, in a few lines." },
  { label: "Plan my day", send: "Plan my day. Pick what to do today from what's late, due soon and in progress, in a sensible order, and suggest When days for them." },
];

const supabase = createClient();

export default function AiPage() {
  const store = useStore();
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+1rem)] md:bottom-6");
  const [ready, setReady] = useState<boolean | null>(null);
  const [settings, setSettings] = useState<Settings>({ provider: "gemini", model: "", ollama_url: "" });
  const [chats, setChats] = useState<Chat[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [listOpen, setListOpen] = useState(true);
  const [phoneList, setPhoneList] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  // Load settings and the chat list. A missing table means the migration isn't applied yet.
  useEffect(() => {
    let live = true;
    (async () => {
      const [{ data: s }, { data: c, error: e }] = await Promise.all([
        supabase.from("ai_settings").select("provider,model,ollama_url").maybeSingle(),
        supabase.from("ai_chats").select("id,title,updated_at").order("updated_at", { ascending: false }).limit(100),
      ]);
      if (!live) return;
      if (e) return setReady(false);
      if (s) setSettings({ provider: s.provider as AiProvider, model: s.model ?? "", ollama_url: s.ollama_url ?? "" });
      setChats(c ?? []);
      setReady(true);
    })();
    return () => {
      live = false;
    };
  }, []);

  const openChat = useCallback(async (id: string | null) => {
    setChatId(id);
    setError("");
    setPhoneList(false);
    if (!id) return setMsgs([]);
    const { data } = await supabase.from("ai_messages").select("id,role,content,actions,status").eq("chat_id", id).order("created_at");
    setMsgs((data ?? []) as Msg[]);
  }, []);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs.length, busy]);

  const today = todayISO();

  async function send(content: string) {
    content = content.trim();
    if (!content || busy) return;
    setError("");
    setBusy(true);
    setText("");
    // The first message starts a chat, named after it.
    let id = chatId;
    if (!id) {
      const { data, error: e } = await supabase.from("ai_chats").insert({ title: content.slice(0, 60) }).select("id,title,updated_at").single();
      if (e || !data) {
        setBusy(false);
        setText(content);
        return setError("Couldn't start a chat. Check your connection.");
      }
      id = data.id;
      setChatId(id);
      setChats((c) => [data, ...c]);
    }
    const mine: Msg = { id: crypto.randomUUID(), role: "user", content, actions: null, status: null };
    const history = [...msgs, mine];
    setMsgs(history);
    void supabase.from("ai_messages").insert({ id: mine.id, chat_id: id, role: "user", content });
    const messages: AiMessage[] = history.map((m) => ({ role: m.role, content: m.role === "assistant" && m.actions?.length ? `${m.content}\n(Suggested ${m.actions.length} change(s); ${m.status ?? "proposed"}.)` : m.content }));
    const snapshot = boardSnapshot(store, today);
    try {
      let reply;
      if (settings.provider === "ollama") {
        // Ollama is on your own network, so this device asks it directly.
        reply = parseReply(await askProvider({ provider: "ollama", model: settings.model, ollamaUrl: settings.ollama_url, system: systemPrompt(today, snapshot), messages }));
      } else {
        // The server gives up at 60 seconds; don't spin past that.
        const res = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages, snapshot, today }), signal: AbortSignal.timeout(70_000) }).catch((e: Error) => {
          throw new Error(e.name === "TimeoutError" ? GEMINI_BUSY : "Couldn't reach Tagged. Check your connection.");
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data) throw new Error(data?.error ?? (res.status === 504 ? GEMINI_BUSY : "Something went wrong. Try again."));
        reply = data as { reply: string; actions: AiAction[] };
      }
      const theirs: Msg = { id: crypto.randomUUID(), role: "assistant", content: reply.reply, actions: reply.actions.length ? reply.actions : null, status: reply.actions.length ? "proposed" : null };
      setMsgs((m) => [...m, theirs]);
      void supabase.from("ai_messages").insert({ id: theirs.id, chat_id: id, role: "assistant", content: theirs.content, actions: theirs.actions, status: theirs.status });
      void supabase.from("ai_chats").update({ updated_at: new Date().toISOString() }).eq("id", id);
    } catch (e) {
      setError(settings.provider === "ollama" ? `Couldn't reach Ollama at ${settings.ollama_url || "localhost:11434"}. ${(e as Error).message}` : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function setStatus(m: Msg, status: Msg["status"]) {
    setMsgs((all) => all.map((x) => (x.id === m.id ? { ...x, status } : x)));
    void supabase.from("ai_messages").update({ status }).eq("id", m.id);
  }

  function doIt(m: Msg) {
    if (!m.actions) return;
    const { undo, count } = runActions(m.actions, store);
    setStatus(m, "done");
    showToast(count === 1 ? "Done: 1 change" : `Done: ${count} changes`, () => {
      undo();
      setStatus(m, "proposed");
    });
  }

  async function deleteChat(id: string) {
    setChats((c) => c.filter((x) => x.id !== id));
    if (chatId === id) void openChat(null);
    await supabase.from("ai_chats").delete().eq("id", id);
  }

  // Dictation into the box (the browser's own speech-to-text; Safari and Chrome).
  const [listening, setListening] = useState(false);
  const recog = useRef<{ stop: () => void } | null>(null);
  function dictate() {
    if (listening) return recog.current?.stop();
    const W = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Rec = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Rec) return setError("This browser can't take dictation. Try the keyboard's mic.");
    const r = new Rec();
    r.continuous = true;
    r.interimResults = true;
    r.lang = "en-US";
    const start = text ? `${text.trimEnd()} ` : "";
    r.onresult = (e) => {
      let said = "";
      for (let i = 0; i < e.results.length; i++) said += e.results[i][0].transcript;
      setText(start + said);
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recog.current = r;
    r.start();
    setListening(true);
  }

  // Record a summary: record, then Gemini writes a summary and the to-dos.
  const [recording, setRecording] = useState<{ stop: () => void; started: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - recording.started) / 1000)), 1000);
    return () => clearInterval(t);
  }, [recording]);
  async function record() {
    if (recording) return recording.stop();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setError("Tagged needs the microphone for that. Allow it in the browser's settings.");
    }
    const type = ["audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setRecording(null);
      const blob = new Blob(parts, { type: rec.mimeType || "audio/webm" });
      setBusy(true);
      setError("");
      try {
        const res = await fetch("/api/ai/summary", { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Couldn't summarize that.");
        const todos = (data.todos as string[]).map((t): AiAction => ({ type: "add_inbox", title: t, note: `From the recording "${data.title}"` }));
        let id = chatId;
        if (!id) {
          const { data: c } = await supabase.from("ai_chats").insert({ title: `🎙️ ${data.title}`.slice(0, 60) }).select("id,title,updated_at").single();
          if (c) {
            id = c.id;
            setChatId(c.id);
            setChats((all) => [c, ...all]);
          }
        }
        const m: Msg = { id: crypto.randomUUID(), role: "assistant", content: `**${data.title}**\n${data.summary}${todos.length ? "\n\nTo-dos to put in your Inbox:" : ""}`, actions: todos.length ? todos : null, status: todos.length ? "proposed" : null };
        setMsgs((all) => [...all, m]);
        if (id) void supabase.from("ai_messages").insert({ id: m.id, chat_id: id, role: "assistant", content: m.content, actions: m.actions, status: m.status });
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    };
    rec.start(1000);
    setElapsed(0);
    setRecording({ stop: () => rec.state !== "inactive" && rec.stop(), started: Date.now() });
  }

  const empty = msgs.length === 0;
  const who = providerInfo(settings.provider).name;

  const input = (
    <div className={`rounded-xl border border-line bg-panel shadow-card ${empty ? "p-3" : "p-2"}`}>
      <textarea
        ref={box}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void send(text);
          }
        }}
        rows={empty ? 3 : 1}
        placeholder="Capture your thoughts or plans…"
        aria-label="Message"
        className="bare block max-h-48 w-full resize-none bg-transparent px-1.5 py-1 text-[16px] outline-none"
      />
      <div className="mt-1 flex items-center gap-1.5">
        <button type="button" onClick={dictate} aria-label={listening ? "Stop dictation" : "Dictate"} title={listening ? "Stop" : "Dictate"} className={`flex size-9 items-center justify-center rounded-pill ${listening ? "bg-err text-paper" : "text-muted hover:bg-surface hover:text-ink"}`}>
          <MicIcon className="size-[18px]" />
        </button>
        <span className="flex-1 truncate text-[12px] text-muted">{listening ? "Listening…" : `Using ${who}`}</span>
        <button type="button" disabled={!text.trim() || busy} onClick={() => void send(text)} aria-label="Send" className="flex size-9 items-center justify-center rounded-pill bg-accent text-accent-ink disabled:opacity-40">
          <SendIcon className="size-[18px]" />
        </button>
      </div>
    </div>
  );

  const chatList = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1.5 px-2 pt-2 pb-1">
        <button type="button" onClick={() => void openChat(null)} className="btn flex-1 justify-start">
          <PlusIcon className="size-4" /> New chat
        </button>
        <button type="button" onClick={() => setListOpen(false)} aria-label="Hide chats" title="Hide chats" className="iconbtn max-lg:hidden">
          <ChevronLeft className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {chats.length > 0 && <div className="px-2 pt-3 pb-1 text-[12px] font-semibold text-muted">Chats</div>}
        {chats.map((c) => (
          <div key={c.id} className={`group flex items-center rounded-md ${c.id === chatId ? "bg-accent-soft" : "hover:bg-surface"}`}>
            <button type="button" onClick={() => void openChat(c.id)} className="min-w-0 flex-1 truncate px-2.5 py-2 text-left text-[14px]">
              {c.title}
            </button>
            <button type="button" onClick={() => void deleteChat(c.id)} aria-label={`Delete ${c.title}`} className="mr-1 flex size-7 shrink-0 items-center justify-center rounded-pill text-muted opacity-0 group-hover:opacity-100 hover:text-err focus:opacity-100 max-lg:opacity-100">
              <TrashIcon className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );

  if (ready === false)
    return (
      <main className="mx-auto max-w-[640px] px-5 pt-6">
        <h1 className="text-[28px] font-semibold">AI Assistant</h1>
        <p className="mt-2 text-muted">The AI Assistant is waiting on a database change. It shows up once it&apos;s applied.</p>
      </main>
    );

  return (
    <div className="flex h-[calc(100dvh-env(safe-area-inset-top)-var(--tabbar))] min-h-0 lg:h-[100dvh]">
      {/* Chats: a column on a computer (folds away), a sheet on a phone. */}
      {listOpen && <aside className="hidden w-[260px] shrink-0 border-r border-line-soft lg:block">{chatList}</aside>}
      {phoneList && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setPhoneList(false)}>
          <div className="absolute inset-y-0 left-0 w-[82%] max-w-[320px] bg-panel pt-[env(safe-area-inset-top)] shadow-window" onClick={(e) => e.stopPropagation()}>
            {chatList}
          </div>
        </div>
      )}

      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 px-4 pt-3 lg:px-6 lg:pt-5">
          <span className="lg:hidden">
            <BackPill href="/menu" label="Menu" />
          </span>
          {(
            <button
              type="button"
              onClick={() => (window.matchMedia("(min-width: 1024px)").matches ? setListOpen((o) => !o) : setPhoneList(true))}
              aria-label="Chats"
              title="Chats"
              className={`iconbtn ${listOpen ? "lg:hidden" : ""}`}
            >
              <PanelLeftIcon className="size-[18px]" />
            </button>
          )}
          <span className="text-mauve">
            <SparkleIcon className="size-6" />
          </span>
          <h1 className="min-w-0 flex-1 truncate text-[20px] font-semibold">{chatId ? chats.find((c) => c.id === chatId)?.title ?? "AI Assistant" : "AI Assistant"}</h1>
          <Link href="/settings?s=ai" className="btn link text-[13px]">
            {who}
          </Link>
        </div>

        {empty ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 pb-10">
            <div className="w-full max-w-[680px]">
              <div className="mb-5 text-center">
                <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <SparkleIcon className="size-7" />
                </div>
                <h2 className="text-[26px] font-semibold">What&apos;s on your mind?</h2>
                <p className="mt-1 text-muted">Capture an idea, plan your day, or break a project into steps. Nothing changes until you say so.</p>
              </div>
              {input}
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {QUICK.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (q.send) return void send(q.send);
                      setText(q.fill ?? "");
                      setTimeout(() => {
                        box.current?.focus();
                        box.current?.setSelectionRange(9999, 9999);
                      });
                    }}
                    className="btn"
                  >
                    {q.label}
                  </button>
                ))}
                <button type="button" disabled={busy} onClick={() => void record()} className={`btn ${recording ? "danger" : ""}`}>
                  {recording ? <StopIcon className="size-4" /> : <MicIcon className="size-4" />}
                  {recording ? `Stop · ${clock(elapsed * 1000)}` : "Record a summary"}
                </button>
              </div>
              {busy && <p className="mt-4 text-center text-muted">Thinking…</p>}
              {error && <p className="mt-4 text-center text-err">{error}</p>}
            </div>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 lg:px-6">
              <div className="mx-auto flex max-w-[720px] flex-col gap-3 pb-4">
                {msgs.map((m) => (
                  <Bubble key={m.id} m={m} store={store} onDo={() => doIt(m)} onCancel={() => setStatus(m, "cancelled")} />
                ))}
                {busy && <p className="text-muted">Thinking…</p>}
                {error && <p className="text-err">{error}</p>}
                <div ref={end} />
              </div>
            </div>
            <div className="px-4 pb-4 lg:px-6">
              <div className="mx-auto max-w-[720px]">
                {input}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {QUICK.filter((q) => q.send).map((q) => (
                    <button key={q.label} type="button" disabled={busy} onClick={() => void send(q.send!)} className="btn text-[13px]">
                      {q.label}
                    </button>
                  ))}
                  <button type="button" disabled={busy} onClick={() => void record()} className={`btn text-[13px] ${recording ? "danger" : ""}`}>
                    {recording ? `Stop · ${clock(elapsed * 1000)}` : "Record a summary"}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </main>
      {toast}
    </div>
  );
}

type SpeechRec = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void;
  onerror: () => void;
  start: () => void;
  stop: () => void;
};

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** **bold** and "- " lines, nothing else. */
function Plain({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, i) => {
        const bullet = /^\s*[-•*]\s+/.test(line);
        const body = line.replace(/^\s*[-•*]\s+/, "");
        const parts = body.split(/\*\*(.+?)\*\*/g).map((p, k) => (k % 2 ? <strong key={k}>{p}</strong> : p));
        return bullet ? (
          <div key={i} className="flex gap-2 pl-1">
            <span className="text-muted">•</span>
            <span>{parts}</span>
          </div>
        ) : (
          <div key={i} className={line.trim() ? "" : "h-2"}>
            {parts}
          </div>
        );
      })}
    </>
  );
}

function Bubble({ m, store, onDo, onCancel }: { m: Msg; store: ReturnType<typeof useStore>; onDo: () => void; onCancel: () => void }) {
  const lines = useMemo(() => (m.actions ?? []).map((a) => describeAction(a, store)), [m.actions, store]);
  if (m.role === "user")
    return (
      <div className="ml-auto max-w-[85%] rounded-xl rounded-br-sm bg-accent-soft px-3.5 py-2 text-[15px] whitespace-pre-wrap">{m.content}</div>
    );
  return (
    <div className="max-w-[92%] text-[15px] leading-6">
      <Plain text={m.content} />
      {m.actions && (
        <div className="mt-2 rounded-lg border border-line bg-panel p-3 shadow-card">
          <div className="mb-1.5 text-[12px] font-semibold text-muted">
            {m.status === "done" ? "Done" : m.status === "cancelled" ? "Skipped" : `${lines.length} change${lines.length === 1 ? "" : "s"}`}
          </div>
          <ul className={`flex flex-col gap-1 text-[14px] ${m.status === "cancelled" ? "text-muted line-through" : ""}`}>
            {lines.map((l, i) => (
              <li key={i} className="flex gap-2">
                <span className={m.status === "done" ? "text-ok" : "text-muted"}>{m.status === "done" ? "✓" : "•"}</span>
                <span className="min-w-0">{l}</span>
              </li>
            ))}
          </ul>
          {m.status === "proposed" && (
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={onDo} className="btn primary">
                Do it
              </button>
              <button type="button" onClick={onCancel} className="btn">
                No thanks
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
