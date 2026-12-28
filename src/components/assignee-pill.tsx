import { P1, P2, NAME1, NAME2 } from "@/lib/people";
import type { Assignee } from "@/lib/types";

const styles: Record<Assignee, string> = {
  [P1]: "bg-[var(--person1-bg)] text-[var(--person1-fg)]",
  [P2]: "bg-[var(--person2-bg)] text-[var(--person2-fg)]",
  both: "bg-[var(--both-bg)] text-[var(--both-fg)]",
};
const labels: Record<Assignee, string> = {
  [P1]: NAME1,
  [P2]: NAME2,
  both: "Both",
};

export function AssigneePill({ who }: { who: Assignee }) {
  return (
    <span
      className={`shrink-0 rounded-sm px-2 py-0.5 text-[13px] font-semibold ${styles[who]}`}
    >
      {labels[who]}
    </span>
  );
}
