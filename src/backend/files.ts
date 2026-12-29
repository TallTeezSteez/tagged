// Photos and files. They live in Neon's file storage; the database keeps the list, and its row rules say who may touch what.
// The browser sends and gets files straight from storage with a signed link, so a big file never goes through the app's server.
import { AwsClient } from "aws4fetch";
import { as, json, type Who } from "./db";

const DAY = 86_400;
let client: AwsClient | null = null;
function store() {
  const { AWS_ACCESS_KEY_ID: accessKeyId, AWS_SECRET_ACCESS_KEY: secretAccessKey, AWS_ENDPOINT_URL_S3: end } = process.env;
  if (!accessKeyId || !secretAccessKey || !end) throw new Error("File storage isn't connected");
  client ??= new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: process.env.AWS_REGION || "us-east-1", retries: 2 });
  return { client, end: end.replace(/\/$/, "") };
}
const address = (bucket: string, path: string) => `${store().end}/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;

const okPath = (p: unknown): p is string =>
  typeof p === "string" && p.length > 0 && p.length < 900 && !p.startsWith("/") && !/[\u0000-\u001f\\]/.test(p) && !p.split("/").some((x) => x === "" || x === "." || x === "..");

/** A link to look at a file. The same one all day, so the browser keeps the picture instead of getting it again. */
async function viewLink(bucket: string, path: string) {
  const start = new Date(Math.floor(Date.now() / (DAY * 1000)) * DAY * 1000).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const signed = await store().client.sign(`${address(bucket, path)}?X-Amz-Expires=${2 * DAY}`, { aws: { signQuery: true, datetime: start } });
  return signed.url;
}

// Signed first, then sent as a plain address and body: Next.js rewraps a ready-made Request, and a file without its length is refused.
async function send(url: string, method: string, body?: ArrayBuffer | Uint8Array, headers?: Record<string, string>) {
  const signed = await store().client.sign(url, { method, headers });
  return fetch(signed.url, { method, headers: signed.headers, body: body as BodyInit | undefined, cache: "no-store" });
}

export async function putFile(bucket: string, path: string, body: ArrayBuffer | Uint8Array, type: string) {
  const res = await send(address(bucket, path), "PUT", body, { "content-type": type, "cache-control": "private, max-age=31536000, immutable" });
  if (!res.ok) throw new Error(`Storage said ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
export async function fileInfo(bucket: string, path: string): Promise<{ size: number; type: string } | null> {
  const res = await send(address(bucket, path), "HEAD");
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Storage said ${res.status}`);
  return { size: Number(res.headers.get("content-length") ?? 0), type: res.headers.get("content-type") ?? "" };
}
async function dropFile(bucket: string, path: string) {
  const res = await send(address(bucket, path), "DELETE");
  if (!res.ok && res.status !== 404) console.error("Storage delete", res.status);
}

type Bucket = { file_size_limit: number | null; allowed_mime_types: string[] | null };
const why = (status: number, message: string) => json({ statusCode: String(status), error: message, message }, status);

/** POST files/<bucket> with { do: links | upload | done | remove | list, … } */
export async function handleFiles(request: Request, bucket: string, who: Who): Promise<Response> {
  if (request.method !== "POST" || !/^[a-z0-9-]{3,63}$/.test(bucket)) return why(404, "Not here");
  if (who.role === "anon") return why(401, "Log in first");
  const body = (await request.json().catch(() => ({}))) as { do?: string; paths?: unknown; path?: unknown; type?: unknown; size?: unknown };
  const paths = (Array.isArray(body.paths) ? body.paths : []).filter(okPath).slice(0, 1000);

  if (body.do === "links") {
    const { rows } = await as(who, (c) => c.query("select name from storage.objects where bucket_id = $1 and name = any($2::text[])", [bucket, paths]), true);
    const have = new Set(rows.map((r) => r.name));
    return json(await Promise.all(paths.map(async (path) => (have.has(path) ? { path, signedUrl: await viewLink(bucket, path), error: null } : { path, signedUrl: null, error: "Object not found" }))));
  }

  if (body.do === "upload" || body.do === "done") {
    const path = body.path, type = typeof body.type === "string" ? body.type.split(";")[0].trim().toLowerCase() : "";
    if (!okPath(path)) return why(400, "Invalid key");
    const rules = await as(who, (c) => c.query("select file_size_limit, allowed_mime_types from storage.buckets where id = $1", [bucket]), true);
    const b = rules.rows[0] as Bucket | undefined;
    if (!b) return why(404, "Bucket not found");
    if (b.allowed_mime_types && !b.allowed_mime_types.includes(type)) return why(415, `mime type ${type || "unknown"} is not supported`);
    const max = b.file_size_limit ?? 50 * 1024 * 1024;
    const taken = await as(who, (c) => c.query("select 1 from storage.objects where bucket_id = $1 and name = $2", [bucket, path]), true);
    if (taken.rowCount) return why(409, "The resource already exists");
    if (body.do === "upload") {
      if (!(Number(body.size) > 0) || Number(body.size) > max) return why(413, "The object exceeded the maximum allowed size");
      const headers = { "content-type": type, "cache-control": "private, max-age=31536000, immutable" };
      const signed = await store().client.sign(`${address(bucket, path)}?X-Amz-Expires=600`, { method: "PUT", headers, aws: { signQuery: true, allHeaders: true } });
      return json({ url: signed.url, headers });
    }
    const info = await fileInfo(bucket, path);
    if (!info) return why(404, "The file didn't arrive");
    if (info.size > max) {
      await dropFile(bucket, path);
      return why(413, "The object exceeded the maximum allowed size");
    }
    try {
      await as(who, (c) =>
        c.query("insert into storage.objects (bucket_id, name, owner, metadata) values ($1, $2, $3, $4)", [bucket, path, who.sub ?? null, JSON.stringify({ size: info.size, mimetype: type })]),
      );
    } catch (e) {
      if ((e as { code?: string }).code !== "42501") throw e;
      await dropFile(bucket, path);
      return why(403, "new row violates row-level security policy");
    }
    return json({ path });
  }

  if (body.do === "remove") {
    const { rows } = await as(who, (c) => c.query("delete from storage.objects where bucket_id = $1 and name = any($2::text[]) returning name", [bucket, paths]));
    await Promise.all(rows.map((r) => dropFile(bucket, r.name)));
    return json(rows);
  }

  if (body.do === "list") {
    const { rows } = await as(who, (c) => c.query("select name, coalesce((metadata ->> 'size')::bigint, 0) as size from storage.objects where bucket_id = $1 order by name", [bucket]), true);
    return json(rows);
  }
  return why(400, "Unknown");
}
