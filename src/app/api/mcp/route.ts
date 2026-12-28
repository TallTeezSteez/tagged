import { createAdminClient } from "@/lib/supabase/admin";
import { NAME1, NAME2, OWNER_ID, P1, P2, TIME_ZONE } from "@/lib/people";

// The Tagged MCP connection: lets Claude (Code, Desktop or claude.ai)
// see and add to your Tagged with your private capture key, the same key the iPhone Shortcut and
// Brave use. Same shape as Updraft's connector: plain JSON-RPC over HTTP, a Bearer key.
//
// It only ever sees what your own login sees: the other person's private projects are left out,
// and the other person's key never sees owner-only projects. It can read, add to the Inbox, add projects,
// steps and to-dos, and mark things done. It can't delete anything.
//
//   claude mcp add --transport http tagged https://<your address>/api/mcp --header "Authorization: Bearer <key>"

export const dynamic = "force-dynamic";

type Json = Record<string, unknown>;
const TOOLS = [
  { name: "list_today", description: "What's in Today: late and due-today projects, projects with a When day of today or earlier, and Area to-dos for today.", inputSchema: { type: "object", properties: {} } },
  { name: "list_upcoming", description: "Projects and to-dos with a date in the next N days (default 14).", inputSchema: { type: "object", properties: { days: { type: "number" } } } },
  { name: "list_areas", description: "Every Area with its open projects (id, title, status, due date).", inputSchema: { type: "object", properties: {} } },
  { name: "search_tasks", description: "Find projects, steps and to-dos whose title or notes contain all the words.", inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
  { name: "get_project", description: "One project with its notes and steps.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "add_to_inbox", description: "Save something to the Tagged Inbox to sort later.", inputSchema: { type: "object", properties: { title: { type: "string" }, note: { type: "string" }, url: { type: "string" } }, required: ["title"] } },
  {
    name: "add_project",
    description: "Make a project, in an Area (by its id or name) or with no Area, with optional notes, steps, due date and When day (YYYY-MM-DD).",
    inputSchema: { type: "object", properties: { title: { type: "string" }, area: { type: "string" }, notes: { type: "string" }, steps: { type: "array", items: { type: "string" } }, due_date: { type: "string" }, when_on: { type: "string" } }, required: ["title"] },
  },
  { name: "add_steps", description: "Add steps to the end of a project's checklist.", inputSchema: { type: "object", properties: { project_id: { type: "string" }, steps: { type: "array", items: { type: "string" } } }, required: ["project_id", "steps"] } },
  { name: "add_todo", description: "Add a to-do to an Area (by its id or name), with an optional When day.", inputSchema: { type: "object", properties: { area: { type: "string" }, title: { type: "string" }, when_on: { type: "string" } }, required: ["area", "title"] } },
  { name: "complete", description: "Mark a project, step or Area to-do done.", inputSchema: { type: "object", properties: { kind: { type: "string", enum: ["project", "step", "todo"] }, id: { type: "string" } }, required: ["kind", "id"] } },
];

const today = () => new Date(new Date().toLocaleString("en-US", { timeZone: TIME_ZONE })).toISOString().slice(0, 10);
const isDate = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

async function tool(name: string, args: Json, owner: string) {
  const db = createAdminClient();
  const person = owner === OWNER_ID ? P1 : P2;
  // Only what this login sees on screen (forViewer and private projects).
  const { data: allCards } = await db.from("cards").select("id,title,notes,status,due_date,when_on,folder_id,assignee,private_to,archived_at,priority,position");
  const cards = (allCards ?? []).filter((c) => !c.archived_at && (!c.private_to || c.private_to === owner) && (person === P1 || c.assignee !== P1));
  const open = cards.filter((c) => c.status !== "done");
  const { data: folders } = await db.from("folders").select("id,name,position").order("position");
  // the other person's key skips an Area whose projects are all owner-only (the Claude Area), with its to-dos, like her screens.
  const hidden = (id: string | null) => {
    const all = (allCards ?? []).filter((c) => c.folder_id === id && !c.archived_at);
    return !!id && person !== P1 && all.length > 0 && all.every((c) => c.assignee === P1);
  };
  const { data: allTodos } = await db.from("todos").select("id,title,notes,done,when_on,folder_id,position");
  const todos = (allTodos ?? []).filter((x) => !hidden(x.folder_id));
  const areaOf = (q: unknown) => {
    const s = String(q ?? "").trim().toLowerCase();
    return (folders ?? []).filter((f) => !hidden(f.id)).find((f) => f.id === q || f.name.toLowerCase() === s) ?? null;
  };
  const brief = (c: (typeof cards)[number]) => ({ id: c.id, title: c.title, status: c.status, due_date: c.due_date, when_on: c.when_on, area: folders?.find((f) => f.id === c.folder_id)?.name ?? null });
  const t = today();

  switch (name) {
    case "list_today":
      return {
        projects: open.filter((c) => (c.due_date && c.due_date <= t) || (c.when_on && c.when_on <= t)).map(brief),
        todos: (todos ?? []).filter((x) => !x.done && x.when_on && x.when_on <= t).map((x) => ({ id: x.id, title: x.title, area: folders?.find((f) => f.id === x.folder_id)?.name })),
      };
    case "list_upcoming": {
      const days = Math.min(Math.max(Number(args.days) || 14, 1), 90);
      const end = new Date(Date.parse(t) + days * 864e5).toISOString().slice(0, 10);
      const day = (c: (typeof cards)[number]) => [c.due_date, c.when_on].filter(Boolean).sort()[0] as string | undefined;
      return {
        projects: open.filter((c) => { const d = day(c); return d && d > t && d <= end; }).map(brief),
        todos: (todos ?? []).filter((x) => !x.done && x.when_on && x.when_on > t && x.when_on <= end).map((x) => ({ id: x.id, title: x.title, when_on: x.when_on })),
      };
    }
    case "list_areas":
    {
      return { areas: (folders ?? []).filter((f) => !hidden(f.id)).map((f) => ({ id: f.id, name: f.name, projects: open.filter((c) => c.folder_id === f.id).map(brief) })), no_area: open.filter((c) => !c.folder_id).map(brief) };
    }
    case "search_tasks": {
      const words = String(args.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) return { projects: [] };
      const hit = (s: string) => words.every((w) => s.toLowerCase().includes(w));
      const { data: items } = await db.from("checklist_items").select("id,title,card_id,done").limit(5000);
      const visible = new Set(cards.map((c) => c.id));
      return {
        projects: cards.filter((c) => hit(`${c.title} ${c.notes}`)).slice(0, 20).map(brief),
        steps: (items ?? []).filter((i) => visible.has(i.card_id) && hit(i.title)).slice(0, 20),
        todos: (todos ?? []).filter((x) => hit(`${x.title} ${x.notes}`)).slice(0, 20).map((x) => ({ id: x.id, title: x.title, done: x.done })),
      };
    }
    case "get_project": {
      const c = cards.find((x) => x.id === args.id);
      if (!c) throw new Error("No project with that id.");
      const { data: items } = await db.from("checklist_items").select("id,title,done,is_heading,parent_id,position").eq("card_id", c.id).order("position");
      return { ...brief(c), notes: c.notes, steps: (items ?? []).filter((i) => !i.parent_id).map((i) => ({ id: i.id, title: i.title, done: i.done, heading: i.is_heading })) };
    }
    case "add_to_inbox": {
      const { data, error } = await db.from("inbox_items").insert({ title: String(args.title).slice(0, 500), note: String(args.note ?? "").slice(0, 5000), url: /^https?:\/\//i.test(String(args.url ?? "")) ? String(args.url) : null, source: "ai", sent_by: owner }).select("id").single();
      if (error) throw new Error(error.message);
      return { saved: data.id };
    }
    case "add_project": {
      const area = args.area ? areaOf(args.area) : null;
      if (args.area && !area) throw new Error("No Area by that name.");
      const { data, error } = await db
        .from("cards")
        .insert({
          title: String(args.title).slice(0, 500),
          notes: String(args.notes ?? ""),
          status: isDate(args.due_date) || isDate(args.when_on) ? "todo" : "someday",
          folder_id: area?.id ?? null,
          due_date: isDate(args.due_date) ? args.due_date : null,
          when_on: isDate(args.when_on) ? args.when_on : null,
          priority: "medium",
          position: Date.now(),
          assignee: area && cards.filter((c) => c.folder_id === area.id).length && cards.filter((c) => c.folder_id === area.id).every((c) => c.assignee === P1) ? P1 : null,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      const steps = Array.isArray(args.steps) ? args.steps.map(String).slice(0, 50) : [];
      if (steps.length) await db.from("checklist_items").insert(steps.map((s, i) => ({ card_id: data.id, title: s.slice(0, 500), position: i + 1 })));
      return { project: data.id, steps: steps.length };
    }
    case "add_steps": {
      const c = cards.find((x) => x.id === args.project_id);
      if (!c) throw new Error("No project with that id.");
      const { data: last } = await db.from("checklist_items").select("position").eq("card_id", c.id).order("position", { ascending: false }).limit(1);
      const start = (last?.[0]?.position ?? 0) + 1;
      const steps = (Array.isArray(args.steps) ? args.steps : []).map(String).slice(0, 50);
      const { error } = await db.from("checklist_items").insert(steps.map((s, i) => ({ card_id: c.id, title: s.slice(0, 500), position: start + i })));
      if (error) throw new Error(error.message);
      return { added: steps.length };
    }
    case "add_todo": {
      const area = areaOf(args.area);
      if (!area) throw new Error("No Area by that name.");
      const { data, error } = await db.from("todos").insert({ folder_id: area.id, title: String(args.title).slice(0, 500), when_on: isDate(args.when_on) ? args.when_on : null, position: Date.now() }).select("id").single();
      if (error) throw new Error(error.message);
      return { todo: data.id };
    }
    case "complete": {
      const id = String(args.id);
      if (args.kind === "project") {
        if (!cards.find((c) => c.id === id)) throw new Error("No project with that id.");
        await db.from("cards").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", id);
      } else if (args.kind === "step") {
        const { data: it } = await db.from("checklist_items").select("card_id").eq("id", id).single();
        if (!it || !cards.find((c) => c.id === it.card_id)) throw new Error("No step with that id.");
        await db.from("checklist_items").update({ done: true }).eq("id", id);
      } else {
        if (!todos.find((x) => x.id === id)) throw new Error("No to-do with that id.");
        await db.from("todos").update({ done: true, completed_at: new Date().toISOString() }).eq("id", id);
      }
      return { done: id };
    }
  }
  throw new Error(`Unknown tool ${name}`);
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const key = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim() || url.searchParams.get("key") || "";
  let owner: string | null = null;
  if (key) {
    const { data } = await createAdminClient().rpc("key_owner", { capture_key: key });
    owner = (data as string | null) ?? null;
  }
  if (!owner) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "That key isn't right. Copy it from Tagged → Settings → Capture & Sync." } }, { status: 401 });

  const msg = (await request.json().catch(() => null)) as { id?: unknown; method?: string; params?: Json } | null;
  if (!msg?.method) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Bad request" } }, { status: 400 });
  const reply = (result: unknown) => Response.json({ jsonrpc: "2.0", id: msg.id ?? null, result });
  if (msg.method.startsWith("notifications/")) return new Response(null, { status: 202 });
  if (msg.method === "initialize")
    return reply({ protocolVersion: (msg.params?.protocolVersion as string) ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "tagged", version: "1.0.0" }, instructions: `Tagged is ${NAME1} and ${NAME2}'s project board. Use list_today first. Never guess ids; get them from a list or search.` });
  if (msg.method === "ping") return reply({});
  if (msg.method === "tools/list") return reply({ tools: TOOLS });
  if (msg.method === "tools/call") {
    try {
      const out = await tool(String(msg.params?.name), (msg.params?.arguments as Json) ?? {}, owner);
      return reply({ content: [{ type: "text", text: JSON.stringify(out, null, 1) }] });
    } catch (e) {
      return reply({ content: [{ type: "text", text: (e as Error).message }], isError: true });
    }
  }
  return Response.json({ jsonrpc: "2.0", id: msg.id ?? null, error: { code: -32601, message: "Method not found" } });
}

export function GET() {
  return new Response("Tagged MCP: POST JSON-RPC here with your capture key as a Bearer token.", { status: 405 });
}
