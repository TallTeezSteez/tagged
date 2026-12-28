"use client";

// Settings → AI: which AI the AI Assistant uses
// (Gemini, free, is the default; Ollama on your own computer; Claude or OpenAI with your own
// key), the model, the key (saved where the browser can never read it back), and Test.
// Then the Tagged MCP connection, so Claude itself can see and add to your Tagged.
import { useEffect, useState } from "react";
import { PROVIDERS, askProvider, providerInfo, type AiProvider } from "@/lib/ai";
import { useStore } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";

const supabase = createClient();

export function AiSettings() {
  const { actions } = useStore();
  const [ready, setReady] = useState<boolean | null>(null);
  const [provider, setProvider] = useState<AiProvider>("gemini");
  const [model, setModel] = useState("");
  const [ollamaUrl, setOllamaUrl] = useState("");
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [key, setKey] = useState("");
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      const { data, error } = await supabase.from("ai_settings").select("provider,model,ollama_url").maybeSingle();
      if (!live) return;
      if (error) return setReady(false);
      if (data) {
        setProvider(data.provider as AiProvider);
        setModel(data.model ?? "");
        setOllamaUrl(data.ollama_url ?? "");
      }
      const has = await Promise.all(["gemini", "claude", "openai"].map((p) => supabase.rpc("ai_key_saved", { p_provider: p })));
      if (!live) return;
      setSaved({ gemini: !!has[0].data, claude: !!has[1].data, openai: !!has[2].data });
      setReady(true);
    })();
    return () => {
      live = false;
    };
  }, []);

  async function save(patch: Partial<{ provider: AiProvider; model: string; ollama_url: string }>) {
    setStatus("");
    const next = { provider, model, ollama_url: ollamaUrl, ...patch };
    await supabase.from("ai_settings").upsert({ ...next, updated_at: new Date().toISOString() });
  }

  async function saveKey() {
    const { error } = await supabase.rpc("ai_key_save", { p_provider: provider, p_key: key });
    if (error) return setStatus("Couldn't save the key.");
    setSaved((s) => ({ ...s, [provider]: !!key.trim() }));
    setKey("");
    setStatus(key.trim() ? "Key saved." : "Key removed.");
  }

  async function test() {
    setStatus("Testing…");
    try {
      if (provider === "ollama") {
        await askProvider({ provider, model, ollamaUrl, system: 'Answer only with JSON: {"ok": true}', messages: [{ role: "user", content: "Test" }] });
      } else {
        const res = await fetch("/api/ai/test", { method: "POST" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
      }
      setStatus("It works.");
    } catch (e) {
      setStatus(`Didn't work: ${(e as Error).message}`);
    }
  }

  async function copyMcp(kind: "claude" | "url") {
    const k = await actions.captureKey();
    if (!k) return setStatus("Couldn't get your key. Try again.");
    const url = `${window.location.origin}/api/mcp`;
    const text = kind === "url" ? `${url}?key=${k}` : `claude mcp add --transport http tagged ${url} --header "Authorization: Bearer ${k}"`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      setTimeout(() => setCopied(""), 2500);
    } catch {
      prompt("Copy this:", text);
    }
  }

  if (ready === false) return <p className="hint">The AI Assistant shows up once its database change is applied.</p>;
  if (ready === null) return <p className="hint">Loading…</p>;
  const info = providerInfo(provider);

  return (
    <>
      <h4>AI Assistant</h4>
      <p className="hint">Just your own pick. The assistant only sees what your login sees, and never changes anything until you press Do it.</p>
      <div role="radiogroup" aria-label="Which AI" className="flex flex-col gap-1.5">
        {PROVIDERS.map((p) => (
          <label key={p.id} className={`setcard flex cursor-pointer items-start gap-2.5 ${provider === p.id ? "ring-2 ring-accent" : ""}`}>
            <input
              type="radio"
              name="ai-provider"
              checked={provider === p.id}
              onChange={() => {
                setProvider(p.id);
                setModel("");
                setKey("");
                void save({ provider: p.id, model: "" });
              }}
              className="mt-1"
            />
            <span className="min-w-0">
              <span className="font-semibold">{p.name}</span>
              {p.id !== "ollama" && saved[p.id] && <span className="ml-2 text-[12px] text-ok">Key saved</span>}
              <span className="hint block">{p.note}</span>
            </span>
          </label>
        ))}
      </div>

      <div className="field">
        <label htmlFor="ai-model">
          Model
          <div className="hint">Leave empty for {info.model}.</div>
        </label>
        <input id="ai-model" value={model} placeholder={info.model} onChange={(e) => setModel(e.target.value)} onBlur={() => void save({})} className="w-[200px]" />
      </div>

      {provider === "ollama" ? (
        <div className="field">
          <label htmlFor="ai-ollama">
            Ollama address
            <div className="hint">Like http://localhost:11434 or your home server. Start Ollama with OLLAMA_ORIGINS set to {typeof window !== "undefined" ? window.location.origin : "this site"}.</div>
          </label>
          <input id="ai-ollama" value={ollamaUrl} placeholder="http://localhost:11434" onChange={(e) => setOllamaUrl(e.target.value)} onBlur={() => void save({})} className="w-[220px]" />
        </div>
      ) : (
        <div className="field">
          <label htmlFor="ai-key">
            {info.name} key
            <div className="hint">
              {saved[provider] ? "Saved. Paste a new one to replace it, or save an empty box to remove it." : "Paste your key."}{" "}
              {info.keyUrl && (
                <a href={info.keyUrl} target="_blank" rel="noreferrer" className="text-accent">
                  Get a key
                </a>
              )}
            </div>
          </label>
          <input id="ai-key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={saved[provider] ? "••••••••" : "Key"} className="w-[180px]" />
          <button type="button" onClick={() => void saveKey()} className="btn small">
            Save
          </button>
        </div>
      )}
      <div className="cluster mt-2">
        <button type="button" onClick={() => void test()} className="btn">
          Test
        </button>
        <span className="hint" aria-live="polite">
          {status}
        </span>
      </div>

      <h4>Connect Claude (MCP)</h4>
      <p className="hint">
        Lets Claude (Claude Code, the Claude app, or claude.ai) see your Tagged and add to it: Today, search, add to the Inbox, new projects, steps
        and to-dos, and mark things done. It can&apos;t delete anything. It uses your private capture key, so keep it to yourself.
      </p>
      <div className="cluster mt-2">
        <button type="button" onClick={() => void copyMcp("claude")} className="btn primary">
          {copied === "claude" ? "Copied!" : "Copy Claude Code command"}
        </button>
        <button type="button" onClick={() => void copyMcp("url")} className="btn">
          {copied === "url" ? "Copied!" : "Copy connection link"}
        </button>
      </div>
      <p className="hint">In the Claude app: Settings → Connectors → Add custom connector, and paste the connection link.</p>
    </>
  );
}
