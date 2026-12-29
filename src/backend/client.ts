// Runs in the browser (and on the server, for files): gives a supabase-js client the two parts that work differently here.
// Files go straight to storage with a signed link. Live updates ask a small note "anything new?" every few seconds.
import type { SupabaseClient } from "@supabase/supabase-js";

type Fetch = typeof fetch;
type Failure = { message: string; statusCode?: string };
type Change = { eventType: "*"; table: string };
type Listener = { table: string; run: (c: Change) => void };
type Status = "SUBSCRIBED" | "CLOSED";

function bucketOf(base: string, bucket: string, ask: Fetch) {
  const post = async (body: object): Promise<{ data: unknown; error: Failure | null }> => {
    try {
      const res = await ask(`${base}/files/${bucket}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      return res.ok ? { data, error: null } : { data: null, error: { message: data?.message ?? "Didn't work", statusCode: String(res.status) } };
    } catch (e) {
      return { data: null, error: { message: e instanceof Error ? e.message : "No connection" } };
    }
  };
  type Link = { path: string; signedUrl: string | null; error: string | null };
  const links = async (paths: string[]) => (await post({ do: "links", paths })) as { data: Link[] | null; error: Failure | null };
  return {
    async upload(path: string, file: Blob, options: { contentType?: string } = {}) {
      const type = options.contentType || file.type;
      const start = await post({ do: "upload", path, type, size: file.size });
      if (start.error) return { data: null, error: start.error };
      const { url, headers } = start.data as { url: string; headers: Record<string, string> };
      try {
        const sent = await fetch(url, { method: "PUT", headers, body: file });
        if (!sent.ok) return { data: null, error: { message: `Storage said ${sent.status}` } };
      } catch (e) {
        return { data: null, error: { message: e instanceof Error ? e.message : "No connection" } };
      }
      const done = await post({ do: "done", path, type });
      return done.error ? { data: null, error: done.error } : { data: { path }, error: null };
    },
    remove: (paths: string[]) => post({ do: "remove", paths }),
    // How long a link lasts is the server's choice (up to two days), so the time asked for isn't used.
    createSignedUrls: (paths: string[]) => links(paths),
    async createSignedUrl(path: string) {
      const { data, error } = await links([path]);
      const url = data?.[0]?.signedUrl;
      return url ? { data: { signedUrl: url }, error: null } : { data: null, error: error ?? { message: data?.[0]?.error ?? "Object not found" } };
    },
    listAll: () => post({ do: "list" }) as Promise<{ data: { name: string; size: number }[] | null; error: Failure | null }>,
  };
}
export type Bucket = ReturnType<typeof bucketOf>;

class Channel {
  listeners: Listener[] = [];
  status?: (s: Status) => void;
  constructor(private hub: Live) {}
  on(_kind: string, what: { table: string }, run: (c: Change) => void) {
    this.listeners.push({ table: what.table, run });
    return this;
  }
  subscribe(status?: (s: Status) => void) {
    this.status = status;
    this.hub.add(this);
    return this;
  }
}

/** Live updates and the lists this browser already has. */
class Live {
  private channels = new Set<Channel>();
  private stamp: string | null = null;
  private n: Record<string, number> | null = null;
  private v: Record<string, number> = {};
  private kept = new Map<string, { v: number; body: string; status: number; headers: [string, string][] }>();
  private timer?: ReturnType<typeof setTimeout>;
  private looking: Promise<boolean> | null = null;
  private lookedAt = 0;
  private wrote = false;
  private touched = Date.now();
  /** Fetch with the login on it. */
  ask: Fetch = fetch;
  constructor(private base: string) {
    const active = () => {
      const slept = Date.now() - this.touched > 120_000;
      this.touched = Date.now();
      if (slept) this.soon(0);
    };
    for (const e of ["pointerdown", "keydown", "focus"]) window.addEventListener(e, active, { passive: true });
    window.addEventListener("online", () => this.soon(0));
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && this.soon(0));
  }
  add(c: Channel) {
    this.channels.add(c);
    if (this.n) setTimeout(() => c.status?.("SUBSCRIBED"), 0);
    else this.soon(0);
  }
  remove(c: Channel) {
    this.channels.delete(c);
    c.status?.("CLOSED");
    if (!this.channels.size) clearTimeout(this.timer);
  }
  /** Ask in this many milliseconds instead of at the next turn. */
  private soon(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.turn(), ms);
  }
  private async turn() {
    if (!this.channels.size || document.visibilityState === "hidden") return;
    const fine = await this.look();
    const idle = Date.now() - this.touched;
    this.soon(!fine ? 15_000 : idle < 120_000 ? 4_000 : idle < 600_000 ? 15_000 : 60_000);
  }
  /** Asks what changed. Several askers at once share one answer. False when there's no answer. */
  private look(): Promise<boolean> {
    return (this.looking ??= (async () => {
      const wrote = this.wrote;
      this.wrote = false;
      try {
        const res = await fetch(`${this.base}/live/stamp`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const { stamp } = (await res.json()) as { stamp: string };
        if (stamp !== this.stamp || !this.n || wrote) {
          const full = await this.ask(`${this.base}/live/changes`, { method: "POST", cache: "no-store" });
          if (!full.ok) throw new Error(String(full.status));
          const now = (await full.json()) as { n: Record<string, number>; v: Record<string, number> };
          const before = this.n;
          [this.n, this.v, this.stamp] = [now.n, now.v, stamp];
          this.lookedAt = Date.now();
          if (!before) for (const c of this.channels) c.status?.("SUBSCRIBED");
          else {
            const moved = new Set(Object.keys(now.n).filter((t) => now.n[t] !== before[t]));
            if (moved.size) for (const c of [...this.channels]) for (const l of c.listeners) if (moved.has(l.table)) l.run({ eventType: "*", table: l.table });
          }
        }
        this.lookedAt = Date.now();
        return true;
      } catch {
        this.wrote ||= wrote;
        return false;
      } finally {
        this.looking = null;
      }
    })());
  }
  /** Fetch for the client library: a list whose table (and the ones behind it) hasn't moved is answered from what's here. */
  fetch: Fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const table = url.startsWith(`${this.base}/rest/v1/`) ? url.slice(this.base.length + 9).split("?")[0] : "";
    if ((init.method ?? "GET") !== "GET" || !table) {
      const res = await fetch(input, init);
      if (res.headers.get("x-changed")) {
        this.wrote = true;
        this.lookedAt = 0;
        if (this.channels.size) this.soon(250);
      }
      return res;
    }
    const headers = new Headers(init.headers);
    const person = headers.get("authorization")?.split(".")[1]?.slice(0, 2000) ?? "";
    const key = [url, headers.get("accept"), headers.get("prefer"), subject(person)].join("\n");
    const have = this.kept.get(key);
    if (have && (Date.now() - this.lookedAt < 2_000 || (await this.look())) && !this.wrote && (this.v[table] ?? 0) === have.v)
      return new Response(have.body, { status: have.status, headers: have.headers });
    const res = await fetch(input, init);
    const v = res.headers.get("x-version");
    if (res.ok && v !== null) {
      const body = await res.clone().text();
      if (this.kept.size > 300) this.kept.clear();
      this.kept.set(key, { v: Number(v), body, status: res.status, headers: [...res.headers].filter(([k]) => ["content-type", "content-range"].includes(k)) });
    }
    return res;
  };
}
/** Who a token is for, so one person's lists are never shown to the next one to log in here. */
function subject(claims: string) {
  try {
    return String(JSON.parse(atob(claims.replaceAll("-", "+").replaceAll("_", "/"))).sub);
  } catch {
    return "";
  }
}

const withLogin =
  (client: SupabaseClient, plain: Fetch): Fetch =>
  async (input, init = {}) => {
    const { data } = await client.auth.getSession();
    const headers = new Headers(init.headers);
    if (data.session && !headers.has("authorization")) headers.set("authorization", `Bearer ${data.session.access_token}`);
    return plain(input, { ...init, headers });
  };
const swap = (client: SupabaseClient, parts: object) => {
  for (const [key, value] of Object.entries(parts)) Object.defineProperty(client, key, { value, configurable: true, writable: true });
  return client;
};

/** Server side: files only. */
export function dressed(client: SupabaseClient, base: string, plain: Fetch = fetch): SupabaseClient {
  const ask = withLogin(client, plain);
  return swap(client, { storage: { from: (bucket: string) => bucketOf(base, bucket, ask) } });
}

/** In the browser: files, live updates, and lists that are only fetched again when they changed. `make` gets the fetch to use. */
export function browserClient(base: string, make: (f: Fetch) => SupabaseClient): SupabaseClient {
  const live = new Live(base);
  const client = dressed(make(live.fetch), base);
  live.ask = withLogin(client, (i, o) => fetch(i, o));
  return swap(client, {
    channel: () => new Channel(live),
    removeChannel: async (c: Channel) => {
      live.remove(c);
      return "ok";
    },
  });
}
