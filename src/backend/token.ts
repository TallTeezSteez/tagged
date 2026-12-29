// Login tokens: a signed note that says who you are, good for an hour.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { secret, type Who } from "./db";

const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const key = () => secret("jwt", () => randomBytes(48).toString("base64url"));
const sign = (text: string, k: string) => createHmac("sha256", k).update(text).digest();

export async function makeToken(claims: Record<string, unknown>, seconds: number) {
  const now = Math.floor(Date.now() / 1000);
  const text = `${part({ alg: "HS256", typ: "JWT" })}.${part({ ...claims, iat: now, exp: now + seconds })}`;
  return { token: `${text}.${sign(text, await key()).toString("base64url")}`, expires_at: now + seconds };
}

/** The claims, "expired", or null when it isn't one of ours. */
export async function readToken(token: string): Promise<Who | "expired" | null> {
  const [h, p, s, extra] = token.split(".");
  if (!h || !p || !s || extra !== undefined) return null;
  const want = sign(`${h}.${p}`, await key());
  const got = Buffer.from(s, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const claims = JSON.parse(Buffer.from(p, "base64url").toString()) as Who & { exp?: number };
    if (JSON.parse(Buffer.from(h, "base64url").toString()).alg !== "HS256" || claims.role !== "authenticated" || !claims.sub) return null;
    if (!claims.exp || claims.exp <= Date.now() / 1000) return "expired";
    return claims;
  } catch {
    return null;
  }
}
