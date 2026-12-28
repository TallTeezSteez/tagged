"use client";

// Project templates (2026-11-13, from the TickTick feature list; the
// comments_templates_filters migration): save a project's notes and steps as a template,
// then start new projects from it. Shared with the other person by default. `ready` is false
// until the migration is applied, which hides Save as Template and New from Template.
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Card, Item } from "@/lib/types";

export type TemplateStep = { title: string; heading?: boolean };
export type ProjectTemplate = {
  id: string;
  owner: string;
  shared: boolean;
  name: string;
  notes: string;
  steps: TemplateStep[];
  priority: "high" | "medium" | "low" | null;
  position: number;
};

const supabase = createClient();

export function useTemplates() {
  const [list, setList] = useState<ProjectTemplate[]>([]);
  const [ready, setReady] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("project_templates").select("*").order("position");
    if (!error) {
      setList((data ?? []) as ProjectTemplate[]);
      setReady(true);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  /** Saves a project (its notes and its steps, unchecked) as a new template. */
  const saveFrom = useCallback(async (card: Card, items: Item[]) => {
    const steps: TemplateStep[] = items
      .filter((i) => i.card_id === card.id && !i.parent_id)
      .sort((a, b) => a.position - b.position)
      .map((i) => ({ title: i.title, ...(i.is_heading ? { heading: true } : {}) }));
    const t: ProjectTemplate = {
      id: crypto.randomUUID(),
      owner: "",
      shared: true,
      name: card.title,
      notes: card.notes ?? "",
      steps,
      priority: (card.priority as ProjectTemplate["priority"]) ?? null,
      position: Date.now(),
    };
    const { owner: _owner, ...row } = t;
    void _owner;
    const { error } = await supabase.from("project_templates").insert(row);
    if (!error) setList((l) => [...l, t]);
    return !error;
  }, []);

  const remove = useCallback(async (id: string) => {
    setList((l) => l.filter((t) => t.id !== id));
    await supabase.from("project_templates").delete().eq("id", id);
  }, []);

  const rename = useCallback(async (id: string, name: string) => {
    setList((l) => l.map((t) => (t.id === id ? { ...t, name } : t)));
    await supabase.from("project_templates").update({ name }).eq("id", id);
  }, []);

  return { list, ready, saveFrom, remove, rename, reload: load };
}
