// Reading and saving rows. Understands the part of supabase-js's language the app uses and turns it into one SQL statement,
// run as the person asking. Names are checked and quoted; every value goes in as a parameter, never as text.
import { Answer, as, json, type Who } from "./db";

const MAX = 10_000;
class Bad extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}
const name = (s: string) => {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(s)) throw new Bad(400, "PGRST100", `Can't read the name "${s}"`);
  return `"${s}"`;
};
const OPS: Record<string, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=", like: "like", ilike: "ilike", cs: "@>", cd: "<@", ov: "&&" };
const NOT_COLUMNS = new Set(["select", "order", "limit", "offset", "on_conflict", "columns", "or", "and"]);

/** (a,"b,c",d) → ["a", "b,c", "d"] */
function list(text: string): string[] {
  if (!text.startsWith("(") || !text.endsWith(")")) throw new Bad(400, "PGRST100", "A list needs ( )");
  const out: string[] = [];
  let word = "", quoted = false, was = false;
  const inner = text.slice(1, -1);
  if (!inner) return out;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quoted) {
      if (ch === "\\" && i + 1 < inner.length) word += inner[++i];
      else if (ch === '"') quoted = false;
      else word += ch;
    } else if (ch === '"' && !word && !was) quoted = was = true;
    else if (ch === ",") {
      out.push(word);
      word = "";
      was = false;
    } else word += ch;
  }
  out.push(word);
  return out;
}

function filters(query: URLSearchParams, args: unknown[]): string {
  const parts: string[] = [];
  if (query.has("or") || query.has("and")) throw new Bad(400, "PGRST100", "or / and filters aren't built");
  for (const [column, raw] of query) {
    if (NOT_COLUMNS.has(column)) continue;
    const col = name(column);
    let rest = raw;
    const not = rest.startsWith("not.");
    if (not) rest = rest.slice(4);
    const dot = rest.indexOf(".");
    const op = rest.slice(0, dot), value = rest.slice(dot + 1);
    let sql: string;
    if (dot < 0) throw new Bad(400, "PGRST100", `Can't read the filter on ${column}`);
    if (op === "is") {
      if (!["null", "true", "false"].includes(value)) throw new Bad(400, "PGRST100", "is needs null, true or false");
      sql = `${col} is ${value}`;
    } else if (op === "in") {
      const values = list(value);
      sql = values.length ? `${col} in (${values.map((v) => `$${args.push(v)}`).join(", ")})` : "false";
    } else if (Object.hasOwn(OPS, op)) {
      sql = `${col} ${OPS[op]} $${args.push(op === "like" || op === "ilike" ? value.replaceAll("*", "%") : value)}`;
    } else throw new Bad(400, "PGRST100", `Can't use "${op}"`);
    parts.push(not ? `not (${sql})` : `(${sql})`);
  }
  return parts.length ? ` where ${parts.join(" and ")}` : "";
}

const columns = (query: URLSearchParams) => {
  const s = (query.get("select") ?? "*").trim();
  return s === "*" || s === "" ? "*" : s.split(",").map((c) => name(c.trim())).join(", ");
};

function order(query: URLSearchParams): string {
  const o = query.get("order");
  if (!o) return "";
  return ` order by ${o
    .split(",")
    .map((x) => {
      const [c, ...how] = x.split(".");
      const nulls = how.includes("nullsfirst") ? " nulls first" : how.includes("nullslast") ? " nulls last" : "";
      return `${name(c)}${how.includes("desc") ? " desc" : ""}${nulls}`;
    })
    .join(", ")}`;
}
const whole = (query: URLSearchParams, key: string, otherwise: number) => {
  const v = query.get(key);
  if (v === null) return otherwise;
  if (!/^\d{1,9}$/.test(v)) throw new Bad(400, "PGRST100", `${key} needs a whole number`);
  return Number(v);
};

type Row = { body: string; n: number; v?: number };
function reply(request: Request, row: Row, status: number, headers: Record<string, string> = {}): Response {
  const h = { "content-type": "application/json", "cache-control": "no-store", ...headers };
  if (!(request.headers.get("accept") ?? "").includes("vnd.pgrst.object")) return new Response(request.method === "HEAD" ? null : row.body, { status, headers: h });
  if (row.n !== 1)
    throw new Answer(json({ code: "PGRST116", details: `The result contains ${row.n} rows`, hint: null, message: "Cannot coerce the result to a single JSON object" }, 406));
  return new Response(row.body.slice(1, -1), { status, headers: h });
}

async function read(request: Request, table: string, query: URLSearchParams, who: Who) {
  const args: unknown[] = [];
  const where = filters(query, args);
  const from = `public.${table}${where}`;
  const limit = Math.min(whole(query, "limit", MAX), MAX), offset = whole(query, "offset", 0);
  const count = (request.headers.get("prefer") ?? "").includes("count=");
  const sql = `select ${request.method === "HEAD" ? "'[]'" : "coalesce(json_agg(t), '[]')::text"} as body, count(*)::int as n, backend.version('${table.slice(1, -1)}') as v from (select ${columns(query)} from ${from}${order(query)} limit ${limit} offset ${offset}) t`;
  return as(
    who,
    async (c) => {
      const row = (await c.query(sql, args)).rows[0] as Row;
      const total = count ? (await c.query(`select count(*)::int as n from ${from}`, args)).rows[0].n : "*";
      return reply(request, row, 200, { "content-range": `${row.n ? `${offset}-${offset + row.n - 1}` : "*"}/${total}`, "x-version": String(row.v) });
    },
    true,
  );
}

async function write(request: Request, table: string, query: URLSearchParams, who: Who) {
  const prefer = request.headers.get("prefer") ?? "";
  const back = prefer.includes("return=representation");
  const args: unknown[] = [];
  let sql: string;
  if (request.method === "DELETE") sql = `delete from public.${table}${filters(query, args)}`;
  else {
    const text = await request.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new Bad(400, "PGRST102", "Empty or invalid json");
    }
    if (typeof body !== "object" || body === null) throw new Bad(400, "PGRST102", "Send an object or a list");
    const rows = (Array.isArray(body) ? body : [body]) as Record<string, unknown>[];
    const asked = query.get("columns");
    const keys = asked ? asked.split(",").map((c) => c.trim().replace(/^"|"$/g, "")) : [...new Set(rows.flatMap((r) => Object.keys(r)))];
    const cols = keys.map(name);
    if (request.method === "PATCH") {
      if (!cols.length) return new Response(back ? "[]" : null, { status: back ? 200 : 204 });
      args.push(JSON.stringify(rows[0]));
      // The new values get their own names (n0, n1…), so a filter on the same column can't be ambiguous.
      sql = `update public.${table} set ${cols.map((c, i) => `${c} = v.n${i}`).join(", ")} from (select ${cols.map((c, i) => `${c} as n${i}`).join(", ")} from json_populate_record(null::public.${table}, $1::json)) v${filters(query, args)}`;
    } else {
      if (!rows.length) return new Response(back ? "[]" : null, { status: 201 });
      args.push(JSON.stringify(rows));
      sql = cols.length
        ? `insert into public.${table} (${cols.join(", ")}) select ${cols.join(", ")} from json_populate_recordset(null::public.${table}, $1::json)`
        : `insert into public.${table} default values`;
      if (!cols.length) args.pop();
      if (prefer.includes("resolution=")) {
        const on = query.get("on_conflict");
        const target = on ? on.split(",").map((c) => name(c.trim())).join(", ") : "%PK%";
        const set = cols.map((c) => `${c} = excluded.${c}`).join(", ");
        sql += ` on conflict (${target}) do ${prefer.includes("resolution=ignore") ? "nothing" : `update set ${set}`}`;
      }
    }
  }
  return as(who, async (c) => {
    if (sql.includes("(%PK%)")) {
      const { rows } = await c.query(
        "select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = $1::regclass and i.indisprimary order by array_position(i.indkey::int[], a.attnum::int)",
        [`public.${table}`],
      );
      sql = sql.replace("%PK%", rows.map((r) => name(r.attname)).join(", "));
    }
    const status = request.method === "POST" ? 201 : back ? 200 : 204;
    if (!back) {
      await c.query(sql, args);
      return new Response(null, { status });
    }
    const pick = columns(query);
    const returning = pick === "*" ? `${table}.*` : pick.split(", ").map((x) => `${table}.${x}`).join(", ");
    const row = (await c.query(`with done as (${sql} returning ${returning}) select coalesce(json_agg(done), '[]')::text as body, count(*)::int as n from done`, args)).rows[0] as Row;
    return reply(request, row, status);
  });
}

type Fn = { names: string[]; types: string[]; required: number; set: boolean; composite: boolean; void: boolean };
async function call(request: Request, fn: string, who: Who) {
  if (request.method !== "POST") throw new Bad(405, "PGRST101", "Call functions with POST");
  const body = JSON.parse((await request.text()) || "{}") as Record<string, unknown>;
  const given = Object.keys(body);
  const quoted = name(fn);
  return as(who, async (c) => {
    const { rows } = await c.query(
      `select coalesce(p.proargnames[1:p.pronargs], '{}') as names, array(select format_type(t, null) from unnest(p.proargtypes) with ordinality x(t, i) order by i) as types,
              p.pronargs - p.pronargdefaults as required, p.proretset as set, p.prorettype = 'record'::regtype or rt.typtype = 'c' as composite, p.prorettype = 'void'::regtype as void
       from pg_proc p join pg_type rt on rt.oid = p.prorettype where p.pronamespace = 'public'::regnamespace and p.proname = $1 and p.prokind = 'f'`,
      [fn],
    );
    const f = (rows as Fn[]).find((x) => given.every((g) => x.names.includes(g)) && x.names.slice(0, x.required).every((n) => given.includes(n)));
    if (!f) throw new Bad(404, "PGRST202", `Could not find the function public.${fn}(${given.join(", ")})`);
    const args: unknown[] = [];
    let from = "";
    let pass = "";
    if (given.length) {
      args.push(JSON.stringify(body));
      from = `, json_to_record($1::json) as a(${given.map((g) => `${name(g)} ${f.types[f.names.indexOf(g)]}`).join(", ")})`;
      pass = given.map((g) => `${name(g)} => a.${name(g)}`).join(", ");
    }
    const run = `public.${quoted}(${pass})`;
    const one = `(select 1) one${from}`;
    let sql: string;
    if (f.set) sql = `select coalesce(json_agg(r), '[]')::text as body, count(*)::int as n from ${one} cross join lateral ${run} r`;
    else if (f.composite) sql = `select row_to_json(r)::text as body, 1 as n from ${one} cross join lateral ${run} r`;
    else sql = `select coalesce(to_json(${run})::text, 'null') as body, 1 as n from ${one}`;
    const row = (await c.query(sql, args)).rows[0] as Row;
    if (f.void) return new Response(null, { status: 204 });
    if (f.set) return reply(request, row, 200);
    return new Response(row.body, { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  });
}

const STATUS: Record<string, number> = { "23505": 409, "23503": 409, "28000": 403, "42P01": 404, "42883": 404, "57014": 504 };

export async function handleRest(request: Request, path: string, query: URLSearchParams, who: Who): Promise<Response> {
  try {
    if (path.startsWith("rpc/")) return await call(request, path.slice(4), who);
    const table = name(path);
    if (request.method === "GET" || request.method === "HEAD") return await read(request, table, query, who);
    if (["POST", "PATCH", "DELETE"].includes(request.method)) return await write(request, table, query, who);
    throw new Bad(405, "PGRST101", "Not a way to ask");
  } catch (e) {
    if (e instanceof Answer) return e.response;
    if (e instanceof Bad) return json({ code: e.code, message: e.message, details: null, hint: null }, e.status);
    const p = e as { code?: string; message?: string; detail?: string; hint?: string };
    if (typeof p.code === "string" && /^[0-9A-Z]{5}$/.test(p.code)) {
      const status = p.code === "42501" ? (who.role === "anon" ? 401 : 403) : STATUS[p.code] ?? (/^(08|53|57|58|XX)/.test(p.code) ? 500 : 400);
      if (status >= 500) console.error("Database", p.code, p.message);
      return json({ code: p.code, message: p.message ?? "", details: p.detail ?? null, hint: p.hint ?? null }, status);
    }
    console.error("Database", e);
    return json({ code: "XX000", message: "The database didn't answer. Try again in a moment.", details: null, hint: null }, 503);
  }
}
