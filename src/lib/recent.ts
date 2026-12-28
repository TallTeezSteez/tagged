// Quick Find's Recent (like Things): the lists, Areas and projects opened lately, newest first,
// kept on this device only (tagged.recent).
export type Recent = { kind: "list" | "area" | "project"; id: string };

const KEY = "tagged.recent";

export function readRecent(): Recent[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? (list as Recent[]) : [];
  } catch {
    return [];
  }
}

export function rememberRecent(entry: Recent) {
  try {
    const list = readRecent().filter((r) => !(r.kind === entry.kind && r.id === entry.id));
    localStorage.setItem(KEY, JSON.stringify([entry, ...list].slice(0, 8)));
  } catch {
    // Private mode or storage off: Recent just stays empty.
  }
}
