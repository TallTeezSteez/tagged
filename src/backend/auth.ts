// Logging in, staying logged in, changing a password. Speaks the calls supabase-js makes, so the screens didn't have to change.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { json, pool, type Who } from "./db";
import { makeToken } from "./token";

const HOUR = 3600;
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const no = (status: number, code: string, msg: string) => json({ code: status, error_code: code, msg }, status);

type UserRow = { id: string; email: string; raw_user_meta_data: object; raw_app_meta_data: object; created_at: Date; updated_at: Date; last_sign_in_at: Date | null };
const FIELDS = "id, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at, last_sign_in_at";
const asUser = (u: UserRow) => ({
  id: u.id,
  aud: "authenticated",
  role: "authenticated",
  email: u.email,
  app_metadata: u.raw_app_meta_data,
  user_metadata: u.raw_user_meta_data,
  created_at: u.created_at,
  updated_at: u.updated_at,
  last_sign_in_at: u.last_sign_in_at,
});

async function tx<T>(work: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  let broken: Error | undefined;
  try {
    await c.query("begin");
    const out = await work(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch((x) => (broken = x));
    throw e;
  } finally {
    c.release(broken);
  }
}

async function session(c: PoolClient, u: UserRow, sessionId: string, parent: string | null) {
  const refresh = randomBytes(32).toString("base64url");
  await c.query("insert into backend.refresh_tokens (token_hash, session_id, parent) values ($1, $2, $3)", [hash(refresh), sessionId, parent]);
  await c.query("update backend.sessions set used_at = now() where id = $1", [sessionId]);
  const user = asUser(u);
  const { token, expires_at } = await makeToken(
    { sub: u.id, role: "authenticated", aud: "authenticated", email: u.email, session_id: sessionId, app_metadata: user.app_metadata, user_metadata: user.user_metadata },
    HOUR,
  );
  return { access_token: token, token_type: "bearer", expires_in: HOUR, expires_at, refresh_token: refresh, user };
}

/** Counts wrong passwords; true when it's been too many in the last 15 minutes. */
async function tooMany(keys: [string, number][], wrong: boolean) {
  for (const [key, max] of keys) {
    const { rows } = wrong
      ? await pool().query(
          `insert into backend.tries values ($1, 1, now() + interval '15 minutes')
           on conflict (key) do update set n = case when backend.tries.until < now() then 1 else backend.tries.n + 1 end,
             until = case when backend.tries.until < now() then now() + interval '15 minutes' else backend.tries.until end returning n`,
          [key],
        )
      : await pool().query("select n from backend.tries where key = $1 and until > now()", [key]);
    if (!wrong && rows[0]?.n >= max) return true;
  }
  return false;
}

async function passwordLogin(request: Request, body: { email?: unknown; password?: unknown }) {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 320) : "";
  const password = typeof body.password === "string" ? body.password.slice(0, 1000) : "";
  const bad = () => no(400, "invalid_credentials", "Invalid login credentials");
  if (!email || !password) return bad();
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  const keys: [string, number][] = [[`e:${hash(email)}`, 30], ...(ip ? [[`i:${hash(ip)}`, 20] as [string, number]] : [])];
  if (await tooMany(keys, false)) return no(429, "over_request_rate_limit", "Too many tries. Wait 15 minutes.");
  // A made-up hash for an unknown email, so both answers take as long.
  const { rows } = await pool().query(
    `with u as (select * from auth.users where lower(email) = $1)
     select u.*, extensions.crypt($2, coalesce(u.encrypted_password, '$2a$10$abcdefghijklmnopqrstuuYNcvKhJEk3RKjhCGrqyJaHUw5eFDyFe')) = u.encrypted_password as ok from (select 1) one left join u on true`,
    [email, password],
  );
  if (rows[0]?.ok !== true) {
    await tooMany(keys, true);
    return bad();
  }
  return json(
    await tx(async (c) => {
      const id = randomUUID();
      await c.query("insert into backend.sessions (id, user_id) values ($1, $2)", [id, rows[0].id]);
      await c.query("update auth.users set last_sign_in_at = now() where id = $1", [rows[0].id]);
      await c.query("delete from backend.tries where key = $1 or until < now()", [keys[0][0]]);
      await c.query("delete from backend.sessions where used_at < now() - interval '180 days'");
      return session(c, rows[0], id, null);
    }),
  );
}

async function refreshLogin(body: { refresh_token?: unknown }) {
  const given = typeof body.refresh_token === "string" ? hash(body.refresh_token) : "";
  const out = await tx(async (c) => {
    const { rows } = await c.query(
      `select t.*, s.user_id, t.revoked_at > now() - interval '60 seconds' as just_now
       from backend.refresh_tokens t join backend.sessions s on s.id = t.session_id where t.token_hash = $1 for update of s`,
      [given],
    );
    const t = rows[0];
    if (!t) return null;
    if (t.revoked_at && !t.just_now) {
      // Fine when the answer to the last refresh never arrived: nothing has been made from its child yet.
      const live = await c.query("select 1 from backend.refresh_tokens where session_id = $1 and revoked_at is null and parent = $2", [t.session_id, given]);
      if (!live.rowCount) {
        await c.query("delete from backend.sessions where id = $1", [t.session_id]);
        return null;
      }
    }
    await c.query("update backend.refresh_tokens set revoked_at = coalesce(revoked_at, now()) where token_hash = $1", [given]);
    await c.query("delete from backend.refresh_tokens where session_id = $1 and revoked_at < now() - interval '7 days'", [t.session_id]);
    const u = (await c.query(`select ${FIELDS} from auth.users where id = $1`, [t.user_id])).rows[0];
    return u ? session(c, u, t.session_id, given) : null;
  });
  return out ? json(out) : no(400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
}

export async function handleAuth(request: Request, path: string, query: URLSearchParams, who: Who | "expired" | null): Promise<Response> {
  const body = request.method === "POST" || request.method === "PUT" ? ((await request.json().catch(() => ({}))) as Record<string, unknown>) : {};
  if (path === "token" && request.method === "POST") {
    if (query.get("grant_type") === "password") return passwordLogin(request, body);
    if (query.get("grant_type") === "refresh_token") return refreshLogin(body);
    return no(400, "validation_failed", "Unsupported grant type");
  }
  if (path === "logout" && request.method === "POST") {
    // An hour-old token can still log itself out; it just has nothing left to end.
    if (who && who !== "expired" && who.sub) {
      if (query.get("scope") === "global") await pool().query("delete from backend.sessions where user_id = $1", [who.sub]);
      else await pool().query("delete from backend.sessions where id = $1 and user_id = $2", [who.session_id, who.sub]);
    }
    return new Response(null, { status: 204 });
  }
  if (path === "user") {
    if (!who || who === "expired" || !who.sub) return no(403, "bad_jwt", "Log in first");
    if (request.method === "GET") {
      // From the token itself, so checking who's here doesn't wake the database on every page.
      return json({ id: who.sub, aud: "authenticated", role: "authenticated", email: who.email, app_metadata: who.app_metadata ?? {}, user_metadata: who.user_metadata ?? {}, created_at: new Date(0) });
    }
    if (request.method === "PUT") {
      if (typeof body.password !== "string") return no(400, "validation_failed", "Only the password can be changed here");
      const problem = weak(body.password);
      if (problem) return no(422, "weak_password", problem);
      const u = await setPassword(who.sub, body.password, String(who.session_id ?? ""));
      return u ? json(asUser(u)) : no(404, "user_not_found", "User not found");
    }
  }
  return no(404, "not_found", "Not here");
}

export const weak = (password: string) => (password.length < 8 ? "Password needs at least 8 characters." : Buffer.byteLength(password) > 72 ? "That password is too long." : null);

/** Sets a password and logs out every other device. */
export async function setPassword(userId: string, password: string, keepSession = ""): Promise<UserRow | null> {
  return tx(async (c) => {
    const { rows } = await c.query(`update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf', 10)), updated_at = now() where id = $1 returning ${FIELDS}`, [userId, password]);
    await c.query("delete from backend.sessions where user_id = $1 and id::text <> $2", [userId, keepSession]);
    return rows[0] ?? null;
  });
}

/** Adds a login. Null when the email is already taken. */
export async function addUser(email: string, password: string, meta: object): Promise<string | null> {
  const { rows } = await pool().query(
    "insert into auth.users (email, encrypted_password, raw_user_meta_data) values (lower($1), extensions.crypt($2, extensions.gen_salt('bf', 10)), $3) on conflict do nothing returning id",
    [email, password, JSON.stringify(meta)],
  );
  return rows[0]?.id ?? null;
}
export async function removeUser(id: string) {
  await pool().query("delete from auth.users where id = $1", [id]);
}
