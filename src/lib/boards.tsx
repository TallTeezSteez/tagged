"use client";

import { keepUnchanged } from "@/lib/keep-unchanged";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { daysFromToday } from "@/lib/dates";
import { priorityRank, type Priority } from "@/lib/types";
import { WORK_COLUMNS, type WorkStatus } from "@/lib/work-board";

// Your own boards: plain card boards like Work, made from the menu.
// A board belongs to whoever made it and is private to them unless they share it with the
// other person (see the boards migration). The store loads on its own Realtime channel and
// treats missing tables as "no boards", so nothing breaks before the migration is applied.

export type BoardStatus = WorkStatus;
export const BOARD_COLUMNS = WORK_COLUMNS;
export type BoardMode = "personal" | "work";

export type UserBoard = {
  id: string;
  name: string;
  color: string;
  owner_id: string;
  shared: boolean;
  mode: BoardMode;
  position: number;
};

export type BoardCard = {
  id: string;
  board_id: string;
  title: string;
  notes: string;
  status: BoardStatus;
  due_date: string | null; // "YYYY-MM-DD"
  priority: Priority | null;
  position: number;
  completed_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

// A step on a card (parent_id null) or a sub-task of a step.
export type BoardItem = {
  id: string;
  board_id: string;
  card_id: string;
  parent_id: string | null;
  title: string;
  done: boolean;
  position: number;
};

export type BoardLink = {
  id: string;
  board_id: string;
  card_id: string;
  name: string;
  url: string;
  position: number;
};

export const boardStepsOf = (items: BoardItem[], cardId: string) =>
  items.filter((i) => i.card_id === cardId && !i.parent_id);
export const boardSubtasksOf = (items: BoardItem[], stepId: string) => items.filter((i) => i.parent_id === stepId);

export const byBoardPriorityThenPosition = (a: BoardCard, b: BoardCard) =>
  priorityRank(a) - priorityRank(b) || a.position - b.position;

export const isBoardCardLate = (c: BoardCard) =>
  c.status !== "done" && !!c.due_date && daysFromToday(c.due_date) < 0;

type Data = { boards: UserBoard[]; cards: BoardCard[]; items: BoardItem[]; links: BoardLink[] };
const EMPTY: Data = { boards: [], cards: [], items: [], links: [] };

type BoardsStore = Data & {
  /** The signed-in login, so the menu can tell your boards from ones shared with you. */
  userId: string | null;
  loading: boolean;
  actions: ReturnType<typeof makeActions>;
};
const BoardsContext = createContext<BoardsStore | null>(null);

const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;
const TABLES = ["boards", "board_cards", "board_checklist_items", "board_links"] as const;

export function BoardsProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [engine] = useState(() => createEngine(setData, () => setLoading(false)));

  useEffect(() => {
    const { supabase, reload } = engine;
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reloadSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(reload, 250);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") reloadSoon();
    };
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (cancelled) return;
      if (!session) {
        setLoading(false);
        return;
      }
      setUserId(session.user.id);
      reload();
      let ch = supabase.channel("user-boards");
      for (const table of TABLES) {
        ch = ch.on("postgres_changes", { event: "*", schema: "public", table }, reloadSoon);
      }
      ch.subscribe();
      channel = ch;
      document.addEventListener("visibilitychange", onVisible);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) supabase.removeChannel(channel);
    };
  }, [engine]);

  const value = useMemo(() => ({ ...data, userId, loading, actions: engine.actions }), [data, userId, loading, engine]);
  return <BoardsContext.Provider value={value}>{children}</BoardsContext.Provider>;
}

export function useBoards() {
  const store = useContext(BoardsContext);
  if (!store) throw new Error("useBoards must be used inside BoardsProvider");
  return store;
}

type SetData = (change: (d: Data) => Data) => void;

function createEngine(publish: (d: Data) => void, onLoaded: () => void) {
  const supabase = createClient();
  let current = EMPTY;
  const setData: SetData = (change) => {
    const next = change(current);
    if (next === current) return;
    current = next;
    publish(current);
  };

  async function reload() {
    const [boards, cards, items, links] = await Promise.all([
      supabase.from("boards").select("*"),
      supabase.from("board_cards").select("*"),
      supabase.from("board_checklist_items").select("*"),
      supabase.from("board_links").select("*"),
    ]);
    const error = boards.error || cards.error || items.error || links.error;
    if (error) {
      // Until the boards migration is applied the tables don't exist: no boards, no fuss.
      console.warn("Boards not available yet", error.message);
      onLoaded();
      return;
    }
    setData((prev) => keepUnchanged(prev, {
      boards: (boards.data as UserBoard[]).sort(byPosition),
      cards: (cards.data as BoardCard[]).sort(byPosition),
      items: (items.data as BoardItem[]).sort(byPosition),
      links: (links.data as BoardLink[]).sort(byPosition),
    }));
    onLoaded();
  }

  return { supabase, reload, actions: makeActions(supabase, setData, () => current, reload) };
}

export type NewBoardCard = {
  title: string;
  status?: BoardStatus;
  notes?: string;
  due_date?: string | null;
  priority?: Priority | null;
};

function makeActions(
  supabase: ReturnType<typeof createClient>,
  setData: SetData,
  get: () => Data,
  reload: () => Promise<void>,
) {
  // Change the screen right away, save in the background, and reload if it fails.
  async function save(local: (d: Data) => Data, remote: () => PromiseLike<{ error: unknown }>) {
    setData(local);
    const { error } = await remote();
    if (error) {
      console.error(error);
      alert("That change didn't save. Check your connection and try again.");
      await reload();
    }
  }

  const nextPosition = (list: { position: number }[]) =>
    list.length ? Math.max(...list.map((x) => x.position)) + 1 : 1;

  /** A position that puts something just above `beforeId` in `sorted` (or at the end). */
  function positionBefore(sorted: { id: string; position: number }[], beforeId: string | null) {
    const index = beforeId ? sorted.findIndex((x) => x.id === beforeId) : -1;
    if (index === -1) return nextPosition(sorted);
    const after = sorted[index].position;
    const before = index > 0 ? sorted[index - 1].position : after - 1;
    return (before + after) / 2;
  }

  function patchCard(id: string, patch: Partial<BoardCard>) {
    const full = { ...patch, updated_at: new Date().toISOString() };
    save(
      (d) => ({ ...d, cards: d.cards.map((c) => (c.id === id ? { ...c, ...full } : c)).sort(byPosition) }),
      () => supabase.from("board_cards").update(full).eq("id", id),
    );
  }

  return {
    // ---------- boards ----------

    /** Makes a board and returns its id. The owner is filled in by the database. */
    createBoard(fields: { name: string; color: string; mode: BoardMode; shared: boolean }, ownerId: string) {
      const row = {
        id: crypto.randomUUID(),
        name: fields.name.trim(),
        color: fields.color,
        mode: fields.mode,
        shared: fields.shared,
        position: nextPosition(get().boards),
      };
      save(
        (d) => ({ ...d, boards: [...d.boards, { ...row, owner_id: ownerId }] }),
        () => supabase.from("boards").insert(row),
      );
      return row.id;
    },

    updateBoard(id: string, patch: Partial<Pick<UserBoard, "name" | "color" | "mode" | "shared">>) {
      save(
        (d) => ({ ...d, boards: d.boards.map((b) => (b.id === id ? { ...b, ...patch } : b)) }),
        () => supabase.from("boards").update(patch).eq("id", id),
      );
    },

    deleteBoard(id: string) {
      save(
        (d) => ({
          boards: d.boards.filter((b) => b.id !== id),
          cards: d.cards.filter((c) => c.board_id !== id),
          items: d.items.filter((i) => i.board_id !== id),
          links: d.links.filter((l) => l.board_id !== id),
        }),
        () => supabase.from("boards").delete().eq("id", id),
      );
    },

    // ---------- cards ----------

    /** Adds a card at the bottom of its priority group. New cards start as Medium. */
    createCard(boardId: string, fields: NewBoardCard) {
      // A card with a due date doesn't wait in Backlog (same rule as Projects).
      const status = fields.status ?? (fields.due_date ? "todo" : "backlog");
      const row = {
        id: crypto.randomUUID(),
        board_id: boardId,
        title: fields.title.trim(),
        notes: fields.notes ?? "",
        status,
        due_date: fields.due_date ?? null,
        priority: fields.priority === undefined ? ("medium" as Priority) : fields.priority,
        position: nextPosition(get().cards.filter((c) => c.board_id === boardId && c.status === status && !c.archived_at)),
        completed_at: status === "done" ? new Date().toISOString() : null,
      };
      const now = new Date().toISOString();
      const card: BoardCard = { ...row, archived_at: null, created_at: now, updated_at: now };
      save(
        (d) => ({ ...d, cards: [...d.cards, card] }),
        () => supabase.from("board_cards").insert(row),
      );
      return card.id;
    },

    updateCard(id: string, patch: Partial<Pick<BoardCard, "title" | "notes" | "due_date" | "priority">>) {
      const card = get().cards.find((c) => c.id === id);
      const change: Partial<BoardCard> = { ...patch };
      // A Backlog card that gets a due date moves to the end of Up Next.
      if (card?.status === "backlog" && patch.due_date) {
        change.status = "todo";
        change.position = nextPosition(
          get().cards.filter((c) => c.board_id === card.board_id && c.status === "todo" && !c.archived_at),
        );
      }
      patchCard(id, change);
    },

    /** Moves a card to a column, just above another card with the same priority (or to the end of its group). */
    moveCard(id: string, status: BoardStatus, beforeId: string | null = null) {
      const card = get().cards.find((c) => c.id === id);
      if (!card) return;
      const rank = priorityRank(card);
      const group = get()
        .cards.filter(
          (c) => c.board_id === card.board_id && c.status === status && !c.archived_at && c.id !== id && priorityRank(c) === rank,
        )
        .sort(byPosition);
      const position = positionBefore(group, beforeId);
      const completed_at = status !== "done" ? null : card.status === "done" ? card.completed_at : new Date().toISOString();
      patchCard(id, { status, position, completed_at });
    },

    deleteCard(id: string) {
      save(
        (d) => ({
          ...d,
          cards: d.cards.filter((c) => c.id !== id),
          items: d.items.filter((i) => i.card_id !== id),
          links: d.links.filter((l) => l.card_id !== id),
        }),
        () => supabase.from("board_cards").delete().eq("id", id),
      );
    },

    // ---------- checklist ----------

    addItem(cardId: string, title: string, parentId: string | null = null) {
      const card = get().cards.find((c) => c.id === cardId);
      if (!title.trim() || !card) return;
      const item: BoardItem = {
        id: crypto.randomUUID(),
        board_id: card.board_id,
        card_id: cardId,
        parent_id: parentId,
        title: title.trim(),
        done: false,
        position: nextPosition(get().items.filter((i) => i.card_id === cardId && i.parent_id === parentId)),
      };
      save(
        (d) => ({ ...d, items: [...d.items, item] }),
        () => supabase.from("board_checklist_items").insert(item),
      );
    },

    toggleItem(id: string) {
      const item = get().items.find((i) => i.id === id);
      if (!item) return;
      const done = !item.done;
      save(
        (d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, done } : i)) }),
        () => supabase.from("board_checklist_items").update({ done }).eq("id", id),
      );
    },

    deleteItem(id: string) {
      save(
        (d) => ({ ...d, items: d.items.filter((i) => i.id !== id && i.parent_id !== id) }),
        () => supabase.from("board_checklist_items").delete().eq("id", id),
      );
    },

    /** Drag a step or sub-task up or down: just above another one, or to the end. */
    moveItem(id: string, beforeId: string | null) {
      const item = get().items.find((i) => i.id === id);
      if (!item) return;
      const siblings = get()
        .items.filter((i) => i.card_id === item.card_id && i.parent_id === item.parent_id && i.id !== id)
        .sort(byPosition);
      const position = positionBefore(siblings, beforeId);
      save(
        (d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, position } : i)).sort(byPosition) }),
        () => supabase.from("board_checklist_items").update({ position }).eq("id", id),
      );
    },

    // ---------- links ----------

    addLink(cardId: string, name: string, url: string) {
      const card = get().cards.find((c) => c.id === cardId);
      if (!card) return;
      const link: BoardLink = {
        id: crypto.randomUUID(),
        board_id: card.board_id,
        card_id: cardId,
        name: name.trim(),
        url: url.trim(),
        position: nextPosition(get().links.filter((l) => l.card_id === cardId)),
      };
      save(
        (d) => ({ ...d, links: [...d.links, link] }),
        () => supabase.from("board_links").insert(link),
      );
    },

    deleteLink(id: string) {
      save(
        (d) => ({ ...d, links: d.links.filter((l) => l.id !== id) }),
        () => supabase.from("board_links").delete().eq("id", id),
      );
    },
  };
}
