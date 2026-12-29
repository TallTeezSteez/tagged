// The one-time move from the old backend. Everything arrives sealed with a key only this app holds (made here, never shown),
// from the one project written in backend.move, and only while backend.move.open is on. Delete this file once the move is done.
import { constants, createDecipheriv, generateKeyPairSync, createPublicKey, privateDecrypt } from "node:crypto";
import { gunzipSync } from "node:zlib";
import type { PoolClient } from "pg";
import { BASE_SQL } from "./base-sql";
import { json, pool, secret } from "./db";
import { putFile } from "./files";

type Table = { schema: string; name: string; columns: string[]; identity: boolean };
type Ddl = { pre: string[]; tables: Table[]; post: string[] };
type Check = Record<string, { n: number; sum: string }>;

const privateKey = () => secret("move", () => generateKeyPairSync("rsa", { modulusLength: 3072 }).privateKey.export({ type: "pkcs8", format: "pem" }) as string);

async function ask<T>(from: string, what: Record<string, string>): Promise<T> {
  const res = await fetch(`https://${from}.supabase.co/functions/v1/move-out?${new URLSearchParams(what)}`, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`The old side said ${res.status} to ${what.part}`);
  const sealed = (await res.json()) as { k: string; iv: string; d: string };
  const key = privateDecrypt({ key: await privateKey(), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(sealed.k, "base64"));
  const data = Buffer.from(sealed.d, "base64");
  const open = createDecipheriv("aes-256-gcm", key, Buffer.from(sealed.iv, "base64"));
  open.setAuthTag(data.subarray(-16));
  return JSON.parse(gunzipSync(Buffer.concat([open.update(data.subarray(0, -16)), open.final()])).toString()) as T;
}

const q = (s: string) => `"${s.replaceAll('"', '""')}"`;
async function rowsInto(c: PoolClient, from: string, what: Record<string, string>, into: string, columns: string[], identity = false) {
  for (let offset = 0; ; ) {
    const { rows, n } = await ask<{ rows: string; n: number }>(from, { ...what, offset: String(offset) });
    if (!n) return offset;
    const cols = columns.map(q).join(", ");
    await c.query(`insert into ${into} (${cols}) ${identity ? "overriding system value " : ""}select ${cols} from json_populate_recordset(null::${into}, $1::json)`, [rows]);
    offset += n;
  }
}

export async function sums(c: Pick<PoolClient, "query">, tables: { schema: string; name: string }[]): Promise<Check> {
  const out: Check = {};
  for (const t of tables) {
    const { rows } = await c.query(`select count(*)::int as n, md5(coalesce(string_agg(md5(t::text), '' order by md5(t::text) collate "C"), '')) as sum from ${q(t.schema)}.${q(t.name)} t`);
    out[`${t.schema}.${t.name}`] = rows[0];
  }
  return out;
}

async function everything(from: string) {
  const ddl = await ask<Ddl>(from, { part: "ddl" });
  const c = await pool().connect();
  try {
    await c.query("begin");
    await c.query("set local timezone = 'UTC'");
    await c.query("set local check_function_bodies = off");
    await c.query("drop schema if exists private cascade");
    await c.query("drop schema public cascade");
    await c.query("create schema public");
    await c.query("delete from auth.users; delete from vault.secrets; delete from storage.objects; delete from storage.buckets; delete from backend.changes");
    for (const p of (await c.query("select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'")).rows) await c.query(`drop policy ${q(p.policyname)} on storage.objects`);
    for (const t of (await c.query("select tgname from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal")).rows) await c.query(`drop trigger ${q(t.tgname)} on auth.users`);
    await c.query(BASE_SQL);
    const run = async (list: string[]) => {
      for (const sql of list) {
        try {
          await c.query(sql);
        } catch (e) {
          throw new Error(`${(e as Error).message} :: ${sql.slice(0, 160)}`);
        }
      }
    };
    await run(ddl.pre);
    await rowsInto(c, from, { part: "users" }, "auth.users", ["id", "email", "encrypted_password", "raw_user_meta_data", "raw_app_meta_data", "created_at", "updated_at", "last_sign_in_at"]);
    await rowsInto(c, from, { part: "vault" }, "vault.secrets", ["name", "secret", "description"]);
    await rowsInto(c, from, { part: "buckets" }, "storage.buckets", ["id", "name", "public", "file_size_limit", "allowed_mime_types"]);
    await rowsInto(c, from, { part: "objects" }, "storage.objects", ["id", "bucket_id", "name", "owner", "metadata", "created_at"]);
    for (const t of ddl.tables) await rowsInto(c, from, { part: "rows", schema: t.schema, table: t.name }, `${q(t.schema)}.${q(t.name)}`, t.columns, t.identity);
    await run(ddl.post);
    await c.query("select backend.watch()");
    const mine = await sums(c, ddl.tables);
    const theirs = await ask<Check>(from, { part: "check" });
    const off = Object.keys(theirs).filter((t) => theirs[t].n !== mine[t]?.n || theirs[t].sum !== mine[t]?.sum);
    if (off.length || Object.keys(mine).length !== Object.keys(theirs).length) throw new Error(`Not the same: ${off.map((t) => `${t} ${mine[t]?.n}/${theirs[t].n}`).join(", ")}`);
    const n = (await c.query("select (select count(*) from auth.users)::int as users, (select count(*) from storage.objects)::int as files, (select count(*) from vault.secrets)::int as secrets")).rows[0];
    await c.query("commit");
    return { ok: true, tables: Object.keys(mine).length, rows: Object.values(mine).reduce((a, x) => a + x.n, 0), same: true, ...n };
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Copies stored files, as many as fit in the time; ask again until left is 0. */
async function someFiles(from: string) {
  const until = Date.now() + 200_000;
  await pool().query("create table if not exists backend.moved_files (name text primary key, size bigint)");
  const { rows } = await pool().query("select o.bucket_id, o.name, (o.metadata ->> 'size')::bigint as size, o.metadata ->> 'mimetype' as type from storage.objects o left join backend.moved_files m on m.name = o.bucket_id || '/' || o.name where m.name is null order by o.name");
  let done = 0;
  const wrong: string[] = [];
  for (let i = 0; i < rows.length && Date.now() < until; i += 8) {
    const part = rows.slice(i, i + 8);
    const links = await ask<Record<string, string>>(from, { part: "links", names: JSON.stringify(part.map((r) => [r.bucket_id, r.name])) });
    await Promise.all(
      part.map(async (r) => {
        const link = links[`${r.bucket_id}/${r.name}`];
        const res = link ? await fetch(link) : null;
        const body = res?.ok ? await res.arrayBuffer() : null;
        if (!body || (r.size !== null && body.byteLength !== r.size)) return void wrong.push(r.name.slice(-12));
        await putFile(r.bucket_id, r.name, body, r.type || "application/octet-stream");
        await pool().query("insert into backend.moved_files values ($1, $2) on conflict do nothing", [`${r.bucket_id}/${r.name}`, body.byteLength]);
        done++;
      }),
    );
  }
  return { ok: !wrong.length, copied: done, left: rows.length - done, wrong };
}

export async function handleMove(step: string): Promise<Response> {
  await pool().query(BASE_SQL);
  if (step === "key") return json({ key: (createPublicKey(await privateKey()).export({ type: "spki", format: "der" }) as Buffer).toString("base64") });
  const { rows } = await pool().query("select open, state ->> 'from' as from from backend.move");
  if (!rows[0]?.open || !/^[a-z]{20}$/.test(rows[0].from ?? "")) return json({ message: "Closed" }, 403);
  try {
    if (step === "all") return json(await everything(rows[0].from));
    if (step === "files") return json(await someFiles(rows[0].from));
  } catch (e) {
    console.error("Move", e);
    return json({ ok: false, message: (e as Error).message }, 500);
  }
  return json({ message: "Not here" }, 404);
}
