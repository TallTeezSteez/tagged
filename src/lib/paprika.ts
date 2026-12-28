// Reads a Paprika export (Paprika → select all → Export → "Paprika Recipe Format", a
// .paprikarecipes file) on the phone or computer, with no library: the file is a zip of
// .paprikarecipe files, and each of those is gzipped JSON with the photo inside as base64.
// The browser's own DecompressionStream does the unzipping.
import { blankRecipe, type Recipe } from "@/lib/meals-math";

export type PaprikaRecipe = Omit<Recipe, "id" | "created_at" | "updated_at"> & {
  /** The photo, still to be shrunk and uploaded. */
  photo: Blob | null;
};

async function inflate(data: Uint8Array, format: "gzip" | "deflate-raw") {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Every file in a zip, by name. */
async function unzip(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  // The end-of-central-directory record is in the last 64 KB.
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("not a zip");
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files: { name: string; data: Uint8Array }[] = [];
  const decoder = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(at, true) !== 0x02014b50) break;
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extraLength + commentLength;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const raw = bytes.subarray(start, start + size);
    if (name.endsWith("/")) continue;
    files.push({ name, data: method === 8 ? await inflate(raw, "deflate-raw") : raw });
  }
  return files;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");

function base64ToBlob(b64: string) {
  const bin = atob(b64.replace(/\s/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return new Blob([out], { type: "image/jpeg" });
}

/** One Paprika recipe's JSON → a Tagged recipe. */
function fromPaprika(j: Record<string, unknown>): PaprikaRecipe {
  const url = text(j.source_url, 2000);
  const cats = Array.isArray(j.categories) ? j.categories.filter((c): c is string => typeof c === "string" && !!c.trim()).map((c) => c.trim().slice(0, 60)) : [];
  return {
    ...blankRecipe(),
    title: text(j.name, 300) || "Untitled recipe",
    description: text(j.description, 5000),
    ingredients: text(j.ingredients, 20000),
    directions: text(j.directions, 50000),
    notes: text(j.notes, 20000),
    nutrition: text(j.nutritional_info, 5000),
    servings: text(j.servings, 100),
    prep_time: text(j.prep_time, 100),
    cook_time: text(j.cook_time, 100),
    total_time: text(j.total_time, 100),
    source: text(j.source, 300),
    source_url: /^https?:\/\//.test(url) ? url : null,
    rating: Math.max(0, Math.min(5, Math.round(Number(j.rating) || 0))),
    favorite: false,
    categories: [...new Set(cats)],
    paprika_uid: text(j.uid, 200) || null,
    photo: typeof j.photo_data === "string" && j.photo_data.length > 100 ? base64ToBlob(j.photo_data) : null,
  };
}

/** Reads a .paprikarecipes export (or a single .paprikarecipe). */
export async function readPaprikaFile(file: File): Promise<PaprikaRecipe[]> {
  const buffer = await file.arrayBuffer();
  const head = new Uint8Array(buffer, 0, 2);
  // A single recipe is just gzip (1f 8b); the full export is a zip (PK).
  const entries = head[0] === 0x1f && head[1] === 0x8b ? [{ name: file.name, data: new Uint8Array(buffer) }] : await unzip(buffer);
  const out: PaprikaRecipe[] = [];
  const decoder = new TextDecoder();
  for (const e of entries) {
    if (!/\.paprikarecipe$/i.test(e.name)) continue;
    try {
      const json = JSON.parse(decoder.decode(await inflate(e.data, "gzip")));
      out.push(fromPaprika(json));
    } catch (err) {
      console.error("Skipped", e.name, err);
    }
  }
  return out;
}
