// Sets up a new, empty database: both logins, then schema.sql with your own details filled in. Run it once:
//   DATABASE_URL=… NEXT_PUBLIC_APP_URL=https://your-tagged.vercel.app npm run db:new -- one@example.com two@example.com
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { BASE_SQL } from "../src/backend/base-sql";

const emails = process.argv.slice(2);
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
const address = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
if (emails.length !== 2 || !url || !address) throw new Error("Give two emails, and set DATABASE_URL and NEXT_PUBLIC_APP_URL first.");

const db = new Client({ connectionString: url });
await db.connect();
if ((await db.query("select to_regclass('public.cards') as x")).rows[0].x) throw new Error("This database already has a Tagged in it. Nothing was changed.");
await db.query("begin");
await db.query(BASE_SQL);
const people: { email: string; id: string; password: string }[] = [];
for (const email of emails) {
  const password = randomBytes(9).toString("base64url");
  const { rows } = await db.query("insert into auth.users (email, encrypted_password) values ($1, extensions.crypt($2, extensions.gen_salt('bf', 10))) returning id", [email, password]);
  people.push({ email, id: rows[0].id, password });
}
const quoted = (s: string) => s.replaceAll("'", "''");
const sql = readFileSync(new URL("schema.sql", import.meta.url), "utf8")
  .replace("00000000-0000-4000-8000-000000000001", people[0].id)
  .replace("00000000-0000-4000-8000-000000000002", people[1].id)
  .replace("https://your-tagged.vercel.app", quoted(address))
  .replace("select 'America/Denver'", `select '${quoted(process.env.NEXT_PUBLIC_TIME_ZONE || "America/Denver")}'`);
await db.query(sql);
await db.query("commit");
await db.end();
console.log("Done. Put the two ids in Vercel, sign in with these, and change the passwords in Settings:");
people.forEach((p, i) => console.log(`NEXT_PUBLIC_PERSON_${i + 1}_ID=${p.id}   ${p.email}   password: ${p.password}`));
