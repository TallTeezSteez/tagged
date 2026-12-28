// Shared by the stores (store.tsx, work-board.tsx, boards.tsx). A plain file,
// not "use client", so nothing server-side ever gets a stand-in for it.

/** After a reload, keeps every part that came back the same as what's already on screen
 * (the same array or object), so a Realtime echo of our own edit doesn't redraw the whole
 * app. Returns prev itself when nothing at all changed. */
export function keepUnchanged<T extends object>(prev: T, next: T): T {
  const out = { ...next } as Record<string, unknown>;
  const old = prev as Record<string, unknown>;
  let changed = Object.keys(old).length !== Object.keys(out).length;
  for (const key of Object.keys(out)) {
    if (old[key] === out[key] || JSON.stringify(old[key]) === JSON.stringify(out[key])) out[key] = old[key];
    else changed = true;
  }
  return changed ? (out as T) : prev;
}
