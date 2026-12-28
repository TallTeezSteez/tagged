"use client";

// New from Template (2026-11-13): pick a saved project template and a new project starts with
// its notes, steps and priority, in the Area you were looking at. Your own templates can be
// renamed or deleted here; the other person's shared ones can only be used.
import { useEffect, useState } from "react";
import { Sheet } from "@/components/sheet";
import { useStore } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import { useTemplates, type ProjectTemplate } from "@/lib/templates";

export function TemplatePicker({ folderId, onClose, onMade }: { folderId: string | null; onClose: () => void; onMade: (id: string, name: string) => void }) {
  const { actions, folders } = useStore();
  const t = useTemplates();
  const [me, setMe] = useState<string | null>(null);
  const [area, setArea] = useState<string>(folderId ?? "");
  useEffect(() => {
    void createClient()
      .auth.getUser()
      .then(({ data }) => setMe(data.user?.id ?? null));
  }, []);

  const use = (tp: ProjectTemplate) => {
    const id = actions.createCard(tp.name, "todo", area || null);
    if (tp.notes.trim()) actions.updateCard(id, { notes: tp.notes });
    if (tp.priority) actions.updateCard(id, { priority: tp.priority });
    for (const s of tp.steps) actions.createItem(id, null, s.title, !!s.heading);
    onMade(id, tp.name);
  };

  return (
    <Sheet open onClose={onClose} title="New from Template">
      {!t.ready ? (
        <p className="text-[15px] text-muted">Templates show up once their database change is applied.</p>
      ) : t.list.length === 0 ? (
        <p className="text-[15px] text-muted">No templates yet. Open a project, then ••• → Save as Template.</p>
      ) : (
        <>
          <label className="mb-3 flex items-center gap-2 text-[14px] text-muted">
            In
            <select value={area} onChange={(e) => setArea(e.target.value)} className="h-9 flex-1 px-2 text-ink">
              <option value="">No Area</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.emoji ? `${f.emoji} ` : ""}
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <ul className="flex flex-col divide-y divide-line-soft rounded-lg border border-line-soft">
            {t.list.map((tp) => {
              const mine = tp.owner === me;
              const steps = tp.steps.filter((s) => !s.heading).length;
              return (
                <li key={tp.id} className="flex items-center gap-2 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-semibold">{tp.name}</div>
                    <div className="text-[12.5px] text-muted">
                      {steps} step{steps === 1 ? "" : "s"}
                      {mine ? "" : " · shared with you"}
                    </div>
                  </div>
                  {mine && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const n = prompt("Template name", tp.name)?.trim();
                          if (n) void t.rename(tp.id, n);
                        }}
                        className="btn small"
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => confirm(`Delete the template "${tp.name}"? Projects made from it stay.`) && void t.remove(tp.id)}
                        className="btn small danger"
                      >
                        Delete
                      </button>
                    </>
                  )}
                  <button type="button" onClick={() => use(tp)} className="btn primary small">
                    Use
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Sheet>
  );
}
