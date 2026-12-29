// The app's own backend, asked the way the app asks it: through supabase-js, on a real Postgres with database/schema.sql in it.
// database/test/run.sh makes the database and runs this (DATABASE_URL points at it).
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { handle } from "../src/backend";
import { BASE_SQL } from "../src/backend/base-sql";
import { dressed, type Bucket } from "../src/backend/client";
import { onChange, pool, readCache } from "../src/backend/db";
import { nextLook, tick, untilTime } from "../src/lib/tick";

const ONE = "00000000-0000-4000-8000-000000000001", TWO = "00000000-0000-4000-8000-000000000002";
const HOST = "http://t.local/api/db";
const direct = (trusted: boolean, ip = "1.1.1.1"): typeof fetch => (i, o) => {
  const r = new Request(i, o);
  r.headers.set("x-real-ip", ip);
  return handle(r, "/api/db", {}, trusted);
};
const make = (trusted = false, ip?: string) => {
  const f = direct(trusted, ip);
  return dressed(createClient(HOST, "public", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: f } }), HOST, f);
};
let one: SupabaseClient, two: SupabaseClient, store: Server;
const kept = new Map<string, { body: Buffer; type: string }>();
const ok = <T extends { data: unknown; error: unknown }>({ data, error }: T) => {
  assert.equal(error, null, JSON.stringify(error));
  return data as NonNullable<Extract<T, { error: null }>["data"]>;
};

before(async () => {
  await pool().query(BASE_SQL);
  await pool().query("select backend.watch()");
  await pool().query("update auth.users set encrypted_password = extensions.crypt('right horse', extensions.gen_salt('bf', 4))");
  [one, two] = [make(), make()];
  ok(await one.auth.signInWithPassword({ email: "a@example.com", password: "right horse" }));
  ok(await two.auth.signInWithPassword({ email: "B@example.com ", password: "right horse" }));
  // A stand-in for file storage: keeps what it's given, and only takes signed links.
  store = createServer((q, s) => {
    const url = new URL(q.url!, "http://x"), parts: Buffer[] = [];
    if (!url.searchParams.has("X-Amz-Signature") && !q.headers.authorization) return void s.writeHead(403).end();
    q.on("data", (d) => parts.push(d)).on("end", () => {
      const key = decodeURIComponent(url.pathname);
      if (q.method === "PUT") kept.set(key, { body: Buffer.concat(parts), type: String(q.headers["content-type"]) });
      if (q.method === "DELETE") kept.delete(key);
      const f = kept.get(key);
      if (q.method !== "DELETE" && !f) return void s.writeHead(404).end();
      s.writeHead(200, f ? { "content-length": f.body.length, "content-type": f.type } : {}).end(q.method === "GET" ? f!.body : undefined);
    });
  });
  await new Promise<void>((r) => store.listen(0, r));
  Object.assign(process.env, { AWS_ACCESS_KEY_ID: "k", AWS_SECRET_ACCESS_KEY: "s", AWS_REGION: "us-east-1", AWS_ENDPOINT_URL_S3: `http://localhost:${(store.address() as { port: number }).port}` });
});
after(async () => {
  store.close();
  await pool().end();
});

test("logging in: wrong password, unknown email, no login", async () => {
  const c = make(false, "2.2.2.2");
  assert.match((await c.auth.signInWithPassword({ email: "a@example.com", password: "wrong" })).error!.message, /Invalid login/);
  assert.match((await c.auth.signInWithPassword({ email: "nobody@example.com", password: "x" })).error!.message, /Invalid login/);
  assert.deepEqual((await c.from("cards").select("*")).data ?? [], []);
  assert.ok((await c.from("cards").insert({ title: "no" })).error);
  assert.equal((await one.auth.getClaims()).data?.claims.sub, ONE);
  assert.equal((await two.auth.getUser()).data.user?.id, TWO);
});

test("too many wrong passwords from one place has to wait", async () => {
  const c = make(false, "3.3.3.3");
  for (let i = 0; i < 20; i++) await c.auth.signInWithPassword({ email: `x${i}@example.com`, password: "wrong" });
  assert.equal((await c.auth.signInWithPassword({ email: "a@example.com", password: "right horse" })).error?.status, 429);
});

test("a made-up, changed or old token is refused", async () => {
  const token = (await one.auth.getSession()).data.session!.access_token;
  const get = (t: string) => handle(new Request(`${HOST}/rest/v1/cards`, { headers: { authorization: `Bearer ${t}` } }), "/api/db");
  assert.equal((await get(token)).status, 200);
  const [h, p, s] = token.split(".");
  const claims = JSON.parse(Buffer.from(p, "base64url").toString());
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  assert.equal((await get(`${h}.${b({ ...claims, sub: TWO })}.${s}`)).status, 401);
  assert.equal((await get(`${b({ alg: "none" })}.${p}.`)).status, 401);
  assert.equal((await get(`${h}.${b({ ...claims, role: "service_role" })}.${s}`)).status, 401);
  // Saying you're the server changes nothing.
  assert.equal((await handle(new Request(`${HOST}/rest/v1/google_accounts`, { headers: { apikey: "service_role", role: "service_role" } }), "/api/db")).status, 401);
});

test("staying logged in: a fresh token, once, and a stolen old one ends it", async () => {
  const c = make(false, "4.4.4.4");
  const first = ok(await c.auth.signInWithPassword({ email: "a@example.com", password: "right horse" })).session!;
  const second = ok(await c.auth.refreshSession({ refresh_token: first.refresh_token })).session!;
  assert.notEqual(second.refresh_token, first.refresh_token);
  // The answer got lost and it asks again: fine.
  ok(await c.auth.refreshSession({ refresh_token: first.refresh_token }));
  const third = ok(await c.auth.refreshSession({ refresh_token: second.refresh_token })).session!;
  await pool().query("update backend.refresh_tokens set revoked_at = now() - interval '5 minutes', parent = null where revoked_at is not null");
  await pool().query("update backend.refresh_tokens set parent = 'other' where revoked_at is null");
  assert.ok((await c.auth.refreshSession({ refresh_token: first.refresh_token })).error);
  assert.ok((await c.auth.refreshSession({ refresh_token: third.refresh_token })).error);
  one = make();
  ok(await one.auth.signInWithPassword({ email: "a@example.com", password: "right horse" }));
});

test("reading and saving", async () => {
  const id = crypto.randomUUID();
  ok({ data: true, error: (await one.from("cards").insert({ id, title: `He said "hi", é 🐻`, assignee: "both", due_date: "2026-01-02" })).error });
  const c = ok(await one.from("cards").select("*").eq("id", id).single());
  assert.equal(c.title, `He said "hi", é 🐻`);
  assert.equal(c.due_date, "2026-01-02");
  const back = ok(await one.from("cards").update({ title: "New" }).eq("id", id).eq("title", c.title).select("id,title"));
  assert.deepEqual(back, [{ id, title: "New" }]);
  assert.deepEqual(ok(await one.from("cards").update({ title: "x" }).eq("id", crypto.randomUUID()).select()), []);
  assert.equal((await one.from("cards").select("id").eq("id", crypto.randomUUID()).maybeSingle()).data, null);
  assert.equal((await one.from("cards").select("id").eq("id", crypto.randomUUID()).single()).error?.code, "PGRST116");
  const names = ['a,b', 'c"d', "e)f", "x.y", "null"];
  ok({ data: 1, error: (await one.from("folders").insert(names.map((name, position) => ({ name, position })))).error });
  assert.equal(ok(await one.from("folders").select("name").in("name", names)).length, 5);
  assert.deepEqual(ok(await one.from("folders").select("name").in("name", names).order("position", { ascending: false }).limit(2)), [{ name: "null" }, { name: "x.y" }]);
  assert.deepEqual(ok(await one.from("folders").select("name").in("name", names).order("position").range(1, 2)), [{ name: 'c"d' }, { name: "e)f" }]);
  const all = await one.from("folders").select("*", { count: "exact", head: true }).in("name", names);
  assert.equal(all.count, 5);
  assert.equal(ok(await one.from("cards").select("id").not("due_date", "is", null).is("archived_at", null).lte("due_date", "2026-01-02").neq("status", "done")).length, 1);
  assert.equal((await one.from("cards").delete().eq("id", id)).error, null);
  assert.equal((await one.from("cards").select("id").eq("id", id).maybeSingle()).data, null);
});

test("saving again over the same row", async () => {
  ok({ data: 1, error: (await one.from("user_settings").upsert({ user_id: ONE, menu_layout: { a: [1, "x"] } })).error });
  assert.deepEqual(ok(await one.from("user_settings").select("menu_layout").eq("user_id", ONE).single()).menu_layout, { a: [1, "x"] });
  const [card, cat] = [crypto.randomUUID(), crypto.randomUUID()];
  await one.from("cards").insert({ id: card, title: "t" });
  assert.equal((await one.from("categories").insert({ id: cat, name: "c", position: 1 })).error, null);
  for (let i = 0; i < 2; i++) assert.equal((await one.from("card_categories").upsert([{ card_id: card, category_id: cat }], { onConflict: "card_id,category_id", ignoreDuplicates: true })).error, null);
  assert.equal((await one.from("card_categories").insert({ card_id: card, category_id: cat })).error?.code, "23505");
  assert.equal((await one.from("card_categories").insert({ card_id: crypto.randomUUID(), category_id: cat })).error?.code, "23503");
});

test("nothing in a request becomes SQL", async () => {
  const raw = (path: string) => handle(new Request(`${HOST}/rest/v1/${path}`), "/api/db", {}, true);
  for (const p of ['cards;drop table cards', 'cards?select=id,(select 1)', "cards?order=id;drop", "cards?id=eq", 'cards?"id"=eq.1', "cards?id=constructor.1", "cards?limit=1;x", "rpc/x()", "pg_catalog.pg_user"])
    assert.ok((await raw(p)).status >= 400, p);
  assert.deepEqual(ok(await one.from("folders").select("id").eq("name", "' or 1=1 --")), []);
  assert.equal((await raw("cards")).status, 200);
});

test("each person sees only what's theirs", async () => {
  await one.from("cards").insert([{ title: "Surprise party", private_to: ONE }]);
  await one.from("work_cards").insert({ title: "Work" });
  assert.equal(ok(await one.from("cards").select("id").eq("title", "Surprise party")).length, 1);
  assert.equal(ok(await two.from("cards").select("id").eq("title", "Surprise party")).length, 0);
  assert.equal(ok(await two.from("work_cards").select("id")).length, 0);
  assert.equal((await two.from("cards").insert({ title: "x", private_to: ONE })).error?.code, "42501");
  assert.ok((await one.from("google_accounts").select("*")).error);
  // One person's request never leaves its name on the connection for the next.
  await Promise.all(Array.from({ length: 30 }, async (_, i) => assert.equal((await (i % 2 ? one : two).from("cards").select("id").eq("title", "Surprise party")).data!.length, i % 2 ? 1 : 0)));
});

test("the database's own functions", async () => {
  assert.equal(ok(await one.rpc("is_finance_member")), true);
  assert.equal(ok(await one.rpc("ai_key_saved", { p_provider: "gemini" })), false);
  assert.equal((await one.rpc("ai_key_save", { p_provider: "gemini", p_key: "k1" })).error, null);
  assert.equal(ok(await one.rpc("ai_key_saved", { p_provider: "gemini" })), true);
  assert.ok((await one.rpc("ai_key_for", { p_user: ONE, p_provider: "gemini" })).error);
  assert.equal(ok(await make(true).rpc("ai_key_for", { p_user: ONE, p_provider: "gemini" })), "k1");
  assert.ok(Array.isArray(ok(await one.rpc("private_expense_stubs"))));
  assert.equal((await one.rpc("not_a_function")).error?.code, "PGRST202");
  assert.equal((await make().rpc("capture_inbox", { capture_key: "wrong", p_title: "t", p_note: "", p_url: null, p_source: "x" })).error?.code, "28000");
  const keys = ok(await make(true).rpc("push_keys"));
  assert.equal(keys.length, 1);
  assert.match(String(ok(await one.rpc("finance_sync_token", { p_reset: false }))), /^\w{32,}$/);
});

test("changing the password logs the other devices out", async () => {
  const other = make(false, "5.5.5.5");
  const was = ok(await other.auth.signInWithPassword({ email: "b@example.com", password: "right horse" })).session!;
  assert.ok((await two.auth.updateUser({ password: "short" })).error);
  ok(await two.auth.updateUser({ password: "a longer one" }));
  assert.ok((await other.auth.refreshSession({ refresh_token: was.refresh_token })).error);
  ok(await two.auth.refreshSession());
  ok(await two.auth.updateUser({ password: "right horse" }));
});

test("photos: up, look, away", async () => {
  const bucket = one.storage.from("photos"), path = "cards/a b/é.jpg";
  const blob = new Blob([new Uint8Array(5000)], { type: "image/jpeg" });
  assert.equal((await bucket.upload(path, blob, { contentType: "image/jpeg" })).error, null);
  assert.ok((await bucket.upload(path, blob, { contentType: "image/jpeg" })).error);
  assert.match((await bucket.upload("x.html", new Blob(["<b>"]), { contentType: "text/html" })).error!.message, /not supported/);
  assert.ok((await bucket.upload("../x.jpg", blob, { contentType: "image/jpeg" })).error);
  assert.ok((await make().storage.from("photos").upload("y.jpg", blob, { contentType: "image/jpeg" })).error);
  const links = ok(await two.storage.from("photos").createSignedUrls([path, "nope.jpg"], 60));
  assert.equal(links[1].signedUrl, null as unknown as string);
  assert.equal((await (await fetch(links[0].signedUrl!)).arrayBuffer()).byteLength, 5000);
  assert.equal(ok(await bucket.createSignedUrl(path, 60)).signedUrl, links[0].signedUrl, "the same link all day");
  assert.deepEqual(ok(await (make(true).storage.from("photos") as unknown as Bucket).listAll()), [{ name: path, size: 5000 }]);
  assert.equal(ok(await one.rpc("finance_storage_usage")).other, 5000);
  assert.equal((await bucket.remove([path])).error, null);
  assert.equal(kept.size, 0);
});

test("live updates: a change moves the counter for its table, a look doesn't", async () => {
  const heard: string[][] = [];
  onChange((t) => void heard.push(t));
  const changes = async () => (await handle(new Request(`${HOST}/live/changes`, { method: "POST" }), "/api/db", {}, true)).json().then((x) => x.n);
  const [before, stamp] = [await changes(), await readCache("stamp")];
  await one.from("cards").select("*");
  assert.equal(await readCache("stamp"), stamp);
  const id = crypto.randomUUID();
  await one.from("cards").insert({ id, title: "live" });
  const now = await changes();
  assert.equal(now.cards, before.cards + 1);
  assert.equal(now.folders, before.folders);
  assert.notEqual(await readCache("stamp"), stamp);
  assert.ok(heard[0].includes("cards"));
  await one.from("cards").insert({ id, title: "twice" }); // refused: nothing changed
  assert.equal((await changes()).cards, now.cards);
  assert.equal((await handle(new Request(`${HOST}/live/changes`, { method: "POST" }), "/api/db")).status, 401);
});

test("what a list hangs on: a project going private moves its steps' version too", async () => {
  const version = async (t: string) => Number((await handle(new Request(`${HOST}/rest/v1/${t}?limit=1`), "/api/db", {}, true)).headers.get("x-version"));
  const [steps, folders] = [await version("checklist_items"), await version("folders")];
  await one.from("cards").insert({ title: "x" });
  assert.ok((await version("checklist_items")) > steps);
  assert.equal(await version("folders"), folders);
});

test("timed work: due reminders once, then quiet until something changes", async () => {
  await one.from("cards").insert({ title: "Due", remind_at: new Date(Date.now() - 60_000).toISOString() });
  const first = await tick();
  assert.ok(!("idle" in first));
  assert.ok(ok(await one.from("cards").select("reminded_at").eq("title", "Due").single()).reminded_at);
  assert.deepEqual(await tick(), { ok: true, idle: true });
  await one.from("cards").insert({ title: "Later", remind_at: new Date(Date.now() + 90 * 60_000).toISOString() });
  assert.ok(!("idle" in (await tick())));
  assert.deepEqual(await tick(), { ok: true, idle: true });
  assert.ok(!("idle" in (await tick(new Date(Date.now() + 91 * 60_000)))));
});

test("when to look again", () => {
  const now = new Date("2026-07-01T18:10:00Z"); // 12:10 in Denver
  assert.equal(untilTime("12:30", now), 20 * 60_000);
  assert.equal(untilTime("12:10", now), 24 * 60 * 60_000);
  const none = { at: null, nag: null, hours: null, habits: null, nagged: null };
  assert.equal(nextLook(none, now) - now.getTime(), 6 * 60 * 60_000);
  assert.equal(nextLook({ ...none, hours: [7, 13] }, now) - now.getTime(), 50 * 60_000);
  assert.equal(nextLook({ ...none, habits: [{ reminders: ["12:15", "20:00"], constant_reminder: false }] }, now) - now.getTime(), 5 * 60_000);
  assert.equal(nextLook({ ...none, nag: new Date(now.getTime() - 20 * 60_000) }, now) - now.getTime(), 10 * 60_000);
});
