"use client";

// Work's Eisenhower Matrix: the
// same boxes, + and •••, Edit matrix and drag-to-change-priority as Personal's, on open Work
// cards, with Work's own saved views (matrix_views.mode = "work"). A card opens on the right on
// a computer (`?c=`), like the rest of Work's lists.
import { dateFields } from "@/components/project/date-picker";
import { MatrixBoard, type MatrixSource } from "@/components/project/matrix";
import type { MatrixRow } from "@/lib/matrix";
import { stepsOf, useWorkBoard, type WorkCard } from "@/lib/work-board";

type Row = MatrixRow & { card: WorkCard };

export function WorkMatrix({ cards, onOpen, onToast }: { cards: WorkCard[]; onOpen: (id: string) => void; onToast: (label: string, undo: () => void) => void }) {
  const { areas, items, actions } = useWorkBoard();
  const source: MatrixSource<Row> = {
    mode: "work",
    rows: cards.map((c) => ({ ...c, folder_id: c.area_id, card: c })),
    areas: [...areas].sort((a, b) => a.position - b.position),
    steps: (id) => stepsOf(items, id),
    open: (r) => onOpen(r.id),
    setPriority: (id, p) => actions.updateCard(id, { priority: p }),
    create: (title, areaId, p, date) => {
      const id = actions.createCard({ title, area_id: areaId, due_date: date.date, ...(p !== undefined ? { priority: p } : {}) });
      if (date.date || date.remind || date.repeat) actions.setDate(id, dateFields(date));
      return id;
    },
    remove: (id) => actions.deleteCard(id),
  };
  return <MatrixBoard source={source} onToast={onToast} />;
}
