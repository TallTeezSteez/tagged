// The database: one small pool, and `as()`, which runs a request as the person asking so the row rules in Postgres decide.
import { Pool, types, type PoolClient } from "pg";
import { getCache } from "@vercel/functions";

let made: Pool | null = null;
export function pool(): Pool {
  if (made) return made;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // "require" already means the certificate is checked; saying so in full keeps it that way in newer versions, and stops a warning in the log
  made = new Pool({ connectionString: url.replace(/sslmode=(require|prefer|verify-ca)\b/, "sslmode=verify-full"), max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 15_000 });
  made.on("error", (e) => console.error("Database connection", e.message));
  return made;
}
types.setTypeParser(20, Number); // bigint: counts, never bigger than a JS number here

export type Role = "anon" | "authenticated" | "service_role";
export type Who = { role: Role; sub?: string; email?: string; [claim: string]: unknown };

/** Stops the transaction and answers with this instead (nothing is saved). */
export class Answer extends Error {
  constructor(public response: Response) {
    super("answer");
  }
}

const after: ((tables: string[]) => void | Promise<void>)[] = [];
/** Runs after a change is saved, with the tables it touched. */
export function onChange(fn: (tables: string[]) => void | Promise<void>) {
  after.push(fn);
}

/** Runs `work` as this person. A Response that comes out of a real change is marked, so the browser knows to look again. */
export async function as<T>(who: Who, work: (c: PoolClient) => Promise<T>, readOnly = false): Promise<T> {
  const c = await pool().connect();
  let broken: Error | undefined;
  try {
    await c.query(readOnly ? "begin read only" : "begin");
    await c.query(
      "select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true), set_config('request.jwt.claim.role', $3, true), set_config('role', $3, true)",
      [JSON.stringify(who), who.sub ?? "", who.role],
    );
    const out = await work(c);
    let tables: string[] = [];
    if (!readOnly) tables = (await c.query("select backend.publish() as t")).rows[0].t ?? [];
    await c.query("commit");
    if (tables.length) {
      await changed(tables);
      if (out instanceof Response) out.headers.set("x-changed", "1");
    }
    return out;
  } catch (e) {
    await c.query("rollback").catch((x) => (broken = x));
    throw e;
  } finally {
    c.release(broken);
  }
}

async function changed(tables: string[]) {
  await setCache("stamp", `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, 30 * 86_400);
  for (const fn of after) {
    try {
      await fn(tables);
    } catch (e) {
      console.error("After a change", e);
    }
  }
}

// A note outside the database, so an open screen can ask "anything new?" without waking it.
const memory = new Map<string, unknown>();
const cache = () => {
  if (!process.env.VERCEL) return null;
  try {
    return getCache({ namespace: `${process.env.VERCEL_PROJECT_ID ?? "app"}-${process.env.VERCEL_ENV === "production" ? "live" : process.env.VERCEL_GIT_COMMIT_REF ?? "preview"}` });
  } catch {
    return null;
  }
};
export async function readCache<T>(key: string): Promise<T | undefined> {
  const c = cache();
  if (!c) return memory.get(key) as T | undefined;
  try {
    return ((await c.get(key)) as T | null) ?? undefined;
  } catch {
    return undefined;
  }
}
export async function setCache(key: string, value: unknown, ttl: number): Promise<void> {
  const c = cache();
  if (!c) return void memory.set(key, value);
  try {
    await c.set(key, value, { ttl });
  } catch (e) {
    console.error("Cache", e);
  }
}

const known = new Map<string, string>();
/** A server secret, made by the app itself the first time and kept in the database. */
export async function secret(name: string, make: () => string): Promise<string> {
  const have = known.get(name);
  if (have) return have;
  const q = "select value from backend.secrets where name = $1";
  let row = (await pool().query(q, [name])).rows[0];
  if (!row) {
    await pool().query("insert into backend.secrets values ($1, $2) on conflict do nothing", [name, make()]);
    row = (await pool().query(q, [name])).rows[0];
  }
  known.set(name, row.value);
  return row.value;
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
