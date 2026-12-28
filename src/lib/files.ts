// File attachments on cards and steps. The bucket only accepts
// these types, up to 25 MB (see the card_files_and_drive migration).

import { OWNER_ID, P1, P2, PARTNER_ID } from "@/lib/people";
import type { Person } from "@/lib/types";

export const MAX_FILE_BYTES = 25 * 1024 * 1024;

const BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  csv: "text/csv",
  md: "text/markdown",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
};
const ALLOWED = new Set(Object.values(BY_EXTENSION));

/** What the file picker offers. */
export const FILE_ACCEPT = [...Object.keys(BY_EXTENSION).map((e) => `.${e}`), ...ALLOWED].join(",");

/** The file's type if Tagged can keep it, else null. Phones sometimes leave the type
 * blank, so the extension decides then. */
export function fileMime(file: File): string | null {
  if (ALLOWED.has(file.type)) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return BY_EXTENSION[ext] ?? null;
}

/** "240 KB", "3.1 MB". */
export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** A short label for the file's icon, like "PDF" or "XLSX". */
export function fileBadge(name: string) {
  const ext = name.includes(".") ? name.split(".").pop()!.toUpperCase() : "FILE";
  return ext.slice(0, 4);
}

// The two accounts (same ids as the card_history migration).
const PEOPLE: Record<string, Person> = {
  [OWNER_ID]: P1,
  [PARTNER_ID]: P2,
};
export function personForUser(uid: string): Person | null {
  return PEOPLE[uid] ?? null;
}
