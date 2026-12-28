// Tagged's own messages, in place of the browser's alert() and confirm() pop-ups: a short
// note at the bottom of the screen (notify), and a small "Are you sure?" window (askConfirm).
// A plain file (no "use client") so the stores can call it; <Notices /> in the app layout
// draws them (src/components/notices.tsx).

export type Note = { id: number; message: string; tone: "plain" | "err" };
export type Ask = {
  id: number;
  title: string;
  body?: string;
  /** The word on the button that goes ahead, like "Delete". */
  confirm: string;
  /** Red button, for deleting. */
  danger: boolean;
  answer: (yes: boolean) => void;
};

type Listener = (state: { note: Note | null; ask: Ask | null }) => void;

let note: Note | null = null;
let ask: Ask | null = null;
let nextId = 1;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<Listener>();
const publish = () => listeners.forEach((l) => l({ note, ask }));

/** For <Notices />: hears every change; returns how to stop listening. */
export function watchNotices(listener: Listener) {
  listeners.add(listener);
  listener({ note, ask });
  return () => {
    listeners.delete(listener);
  };
}

/** A short message at the bottom of the screen that goes away by itself. */
export function notify(message: string, tone: Note["tone"] = "plain") {
  // Nothing is listening on the server or before the app shell is up: the console keeps it.
  if (!listeners.size) return console.warn(message);
  clearTimeout(timer);
  note = { id: nextId++, message, tone };
  publish();
  timer = setTimeout(dismissNote, tone === "err" ? 7000 : 4500);
}

export function dismissNote() {
  clearTimeout(timer);
  note = null;
  publish();
}

/** Asks before something that can't be undone. Resolves true when they go ahead. */
export function askConfirm(q: { title: string; body?: string; confirm?: string; danger?: boolean }): Promise<boolean> {
  // With nothing to draw it, don't go ahead with something that can't be undone.
  if (!listeners.size) return Promise.resolve(false);
  // A second question while one is open: the first counts as "no".
  ask?.answer(false);
  return new Promise((resolve) => {
    const mine: Ask = {
      id: nextId++,
      title: q.title,
      body: q.body,
      confirm: q.confirm ?? "OK",
      danger: q.danger ?? false,
      answer(yes) {
        if (ask !== mine) return;
        ask = null;
        publish();
        resolve(yes);
      },
    };
    ask = mine;
    publish();
  });
}
