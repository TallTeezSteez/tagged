// The two people Tagged is for. Plain file (no "use client") so server code gets the real values.
//
// Their names and login ids come from settings (environment variables, see .env.example), so
// nothing personal is written in the code. In the code they are always "one" and "two": person
// one is the owner, the login that also gets the Work board.
//
// P1 and P2 are what the database calls them. That's "one" and "two" in database/schema.sql; a
// database that was set up with other words says so in NEXT_PUBLIC_PERSON_1_KEY and _2_KEY.
// So always compare with P1 and P2, never with "one" or "two" typed out.

export const P1 = (process.env.NEXT_PUBLIC_PERSON_1_KEY || "one") as "one";
export const P2 = (process.env.NEXT_PUBLIC_PERSON_2_KEY || "two") as "two";

export const NAME1 = process.env.NEXT_PUBLIC_PERSON_1_NAME || "Alex";
export const NAME2 = process.env.NEXT_PUBLIC_PERSON_2_NAME || "Sam";
export const INITIAL1 = NAME1.slice(0, 1).toUpperCase();
export const INITIAL2 = NAME2.slice(0, 1).toUpperCase();

/** Person one's login id (Supabase > Authentication > Users). Also in the database's is_owner(). */
export const OWNER_ID = process.env.NEXT_PUBLIC_PERSON_1_ID || "00000000-0000-4000-8000-000000000001";
/** Person two's login id. */
export const PARTNER_ID = process.env.NEXT_PUBLIC_PERSON_2_ID || "00000000-0000-4000-8000-000000000002";

/** Where the app lives, for links made on the server. */
export const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
/** Shown on the privacy and terms pages (Google asks for a contact). */
export const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "";
/** The time zone reminders and the daily alert go by. */
export const TIME_ZONE = process.env.NEXT_PUBLIC_TIME_ZONE || "America/Denver";

/** Three finance columns are named after the person (split_one, contrib_one, contrib_two). These
 *  turn a row into the names the code uses, and back into the database's own. */
const COLUMNS: [code: string, db: string][] = [
  ["split_one", `split_${P1}`],
  ["contrib_one", `contrib_${P1}`],
  ["contrib_two", `contrib_${P2}`],
];
function rename<T extends object>(row: T, from: 0 | 1): T {
  const out = { ...row } as Record<string, unknown>;
  for (const names of COLUMNS) {
    const a = names[from];
    const b = names[from === 0 ? 1 : 0];
    if (a !== b && a in out) {
      out[b] = out[a];
      delete out[a];
    }
  }
  return out as T;
}
export const fromDb = <T extends object>(row: T): T => rename(row, 1);
export const toDb = <T extends object>(row: T): T => rename(row, 0);
