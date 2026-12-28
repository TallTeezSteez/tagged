"use client";

// Draws Tagged's own messages (src/lib/notice.ts): a short note at the bottom of the screen
// and the small "Are you sure?" window, in the shared theme's toast and dialog. Mounted once
// in the app layout.
import { useEffect, useState } from "react";
import { Scrim } from "@/components/scrim";
import { dismissNote, watchNotices, type Ask, type Note } from "@/lib/notice";

export function Notices() {
  const [state, setState] = useState<{ note: Note | null; ask: Ask | null }>({ note: null, ask: null });
  useEffect(() => watchNotices(setState), []);
  const { note, ask } = state;
  return (
    <>
      {note && (
        <div key={note.id} role={note.tone === "err" ? "alert" : "status"} className="toast undo bottom-[calc(var(--tabbar)+1rem)] md:bottom-6">
          <span className={`min-w-0 flex-1 text-[15px] ${note.tone === "err" ? "text-err" : ""}`}>{note.message}</span>
          <button type="button" onClick={dismissNote} className="btn ghost">
            OK
          </button>
        </div>
      )}
      {ask && (
        <Scrim onClose={() => ask.answer(false)}>
          <div key={ask.id} role="alertdialog" aria-modal="true" aria-label={ask.title} tabIndex={-1} className="dialog narrow">
            <div className="bodypad">
              <h2 className="text-[17px] font-semibold">{ask.title}</h2>
              {ask.body && <p className="mt-1.5 text-[15px] leading-[21px] text-muted">{ask.body}</p>}
            </div>
            <footer>
              <span className="grow" />
              {/* Enter never deletes by accident: the cursor starts on Cancel for a red button. */}
              <button type="button" autoFocus={ask.danger} onClick={() => ask.answer(false)} className="btn">
                Cancel
              </button>
              <button type="button" autoFocus={!ask.danger} onClick={() => ask.answer(true)} className={`btn ${ask.danger ? "danger" : "primary"}`}>
                {ask.confirm}
              </button>
            </footer>
          </div>
        </Scrim>
      )}
    </>
  );
}
