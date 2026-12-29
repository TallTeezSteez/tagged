// The app's own backend, on plain Postgres. One address (/api/db/…) with five parts:
//   auth/v1    logging in            rest/v1  reading and saving rows, and the database's own functions
//   files      photos and files      live     "did anything change?"        functions/v1  the app's own extras
import { handleAuth } from "./auth";
import { json, pool, readCache, type Who } from "./db";
import { handleFiles } from "./files";
import { handleRest } from "./rest";
import { handleMove } from "./move";
import { readToken } from "./token";

export type Extra = (request: Request, who: Who) => Promise<Response>;
export type Options = { extras?: Record<string, Extra>; files?: boolean };
const ANYONE: Who = { role: "anon" };

/** `trusted` is only for the server calling itself: full access, no login. It never comes from a request. */
export async function handle(request: Request, base: string, options: Options = {}, trusted = false): Promise<Response> {
  try {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(`${base}/`)) return json({ message: "Not here" }, 404);
    const path = decodeURIComponent(url.pathname.slice(base.length + 1));

    if (path.startsWith("move/")) return await handleMove(path.slice(5));
    if (path === "live/stamp") return json({ stamp: (await readCache<string>("stamp")) ?? "0" });

    const bearer = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1] ?? "";
    const isToken = bearer.split(".").length === 3;
    const read = trusted ? ({ role: "service_role" } as Who) : isToken ? await readToken(bearer) : null;
    if (path.startsWith("auth/v1/")) return await handleAuth(request, path.slice(8), url.searchParams, read);

    if (read === "expired") return json({ code: "PGRST303", message: "JWT expired", details: null, hint: null }, 401);
    if (isToken && !read) return json({ code: "PGRST301", message: "That login isn't from here. Log in again.", details: null, hint: null }, 401);
    const who = read ?? ANYONE;
    if (path.startsWith("rest/v1/")) return await handleRest(request, path.slice(8), url.searchParams, who);
    if (path.startsWith("files/") && options.files !== false) return await handleFiles(request, path.slice(6), who);
    if (path === "live/changes") {
      if (who.role === "anon") return json({ message: "Log in first" }, 401);
      const { rows } = await pool().query("select c.relname as tbl, coalesce(x.n, 0) as n, backend.version(c.relname) as v from pg_class c left join backend.changes x on x.tbl = c.relname where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'");
      return json({ n: Object.fromEntries(rows.map((r) => [r.tbl, r.n])), v: Object.fromEntries(rows.map((r) => [r.tbl, r.v])) });
    }
    const extra = path.startsWith("functions/v1/") ? options.extras?.[path.slice(13)] : undefined;
    return extra ? await extra(request, who) : json({ message: "Not here" }, 404);
  } catch (e) {
    console.error("Backend", e);
    return json({ code: "XX000", message: "Something went wrong on the server. Try again in a moment.", msg: "Something went wrong on the server. Try again in a moment.", details: null, hint: null }, 500);
  }
}
