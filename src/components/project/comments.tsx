"use client";

// Comments on a project (2026-11-13, from the TickTick feature list; the
// comments_templates_filters migration): a short thread at the bottom of the project page.
// Both of us can comment on any project we can see (private ones stay private, by row level
// security); only the writer edits or deletes a comment. Live on its own channel, loaded only
// while the project is open. Hidden until the migration is applied.
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { NAME1, NAME2, INITIAL1, INITIAL2, OWNER_ID } from "@/lib/people";

type Comment = { id: string; card_id: string; author: string; body: string; created_at: string; edited_at: string | null };

const supabase = createClient();

const when = (iso: string) => {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return d.toLocaleString("en-US", today ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};

export function ProjectComments({ cardId }: { cardId: string }) {
  const [list, setList] = useState<Comment[] | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    const load = async () => {
      const { data, error: e } = await supabase.from("card_comments").select("*").eq("card_id", cardId).order("created_at");
      if (!live) return;
      setList(e ? null : ((data ?? []) as Comment[]));
    };
    void supabase.auth.getUser().then(({ data }) => live && setMe(data.user?.id ?? null));
    void load();
    const ch = supabase
      .channel(`comments-${cardId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "card_comments", filter: `card_id=eq.${cardId}` }, () => void load())
      .subscribe();
    return () => {
      live = false;
      void supabase.removeChannel(ch);
    };
  }, [cardId]);

  if (!list) return null;

  async function post() {
    const body = text.trim();
    if (!body) return;
    setError("");
    const c: Comment = { id: crypto.randomUUID(), card_id: cardId, author: me ?? "", body, created_at: new Date().toISOString(), edited_at: null };
    setList((l) => [...(l ?? []), c]);
    setText("");
    const { error: e } = await supabase.from("card_comments").insert({ id: c.id, card_id: cardId, body });
    if (e) {
      setList((l) => (l ?? []).filter((x) => x.id !== c.id));
      setText(body);
      setError("Couldn't save that comment. Try again.");
    }
  }

  async function saveEdit() {
    if (!editing) return;
    const body = editing.body.trim();
    if (!body) return;
    setList((l) => (l ?? []).map((x) => (x.id === editing.id ? { ...x, body, edited_at: new Date().toISOString() } : x)));
    setEditing(null);
    await supabase.from("card_comments").update({ body, edited_at: new Date().toISOString() }).eq("id", editing.id);
  }

  async function remove(id: string) {
    if (!confirm("Delete this comment?")) return;
    setList((l) => (l ?? []).filter((x) => x.id !== id));
    await supabase.from("card_comments").delete().eq("id", id);
  }

  return (
    <section aria-label="Comments" className="mt-2">
      <div className="px-1.5 pt-[18px] pb-1 text-[15px] font-semibold">
        Comments{list.length ? <span className="ml-1.5 text-muted">{list.length}</span> : null}
      </div>
      <div className="flex flex-col gap-2">
        {list.map((c) => {
          const isOwner = c.author === OWNER_ID;
          const mine = c.author === me;
          return (
            <div key={c.id} className="group flex gap-2.5 px-1.5">
              <span
                aria-hidden
                className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-pill text-[12px] font-semibold text-accent-ink"
                style={{ background: isOwner ? "var(--person1-fg)" : "var(--person2-fg)" }}
              >
                {isOwner ? INITIAL1 : INITIAL2}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2 text-[13px]">
                  <span className="font-semibold">{isOwner ? NAME1 : NAME2}</span>
                  <span className="text-muted">
                    {when(c.created_at)}
                    {c.edited_at ? " · edited" : ""}
                  </span>
                  {mine && editing?.id !== c.id && (
                    <span className="ml-auto flex gap-2 opacity-0 group-hover:opacity-100 focus-within:opacity-100 max-lg:opacity-100">
                      <button type="button" onClick={() => setEditing({ id: c.id, body: c.body })} className="text-muted hover:text-ink">
                        Edit
                      </button>
                      <button type="button" onClick={() => void remove(c.id)} className="text-muted hover:text-err">
                        Delete
                      </button>
                    </span>
                  )}
                </div>
                {editing?.id === c.id ? (
                  <div className="mt-1 flex flex-col gap-1.5">
                    <textarea
                      autoFocus
                      value={editing.body}
                      onChange={(e) => setEditing({ id: c.id, body: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void saveEdit();
                        if (e.key === "Escape") setEditing(null);
                      }}
                      rows={2}
                      aria-label="Edit comment"
                      className="w-full px-2 py-1.5 text-[15px]"
                    />
                    <div className="flex gap-2">
                      <button type="button" onClick={() => void saveEdit()} className="btn primary small">
                        Save
                      </button>
                      <button type="button" onClick={() => setEditing(null)} className="btn small">
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[15px] whitespace-pre-wrap">{c.body}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex items-end gap-2 px-1.5">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void post();
          }}
          rows={1}
          placeholder="Add a comment"
          aria-label="Add a comment"
          className="min-h-9 w-full resize-y px-2.5 py-1.5 text-[15px]"
        />
        <button type="button" disabled={!text.trim()} onClick={() => void post()} className="btn primary">
          Post
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1 px-1.5 text-[13px] text-err">
          {error}
        </p>
      )}
    </section>
  );
}
