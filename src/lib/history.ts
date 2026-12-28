// Plain-language phrasing for a card's History section. See card-history.tsx for the
// list itself; this just turns one CardActivity row into a sentence.

import { shortDate } from "@/lib/dates";
import { ASSIGNEES, PRIORITIES, personName, statusLabel, type CardActivity, type Status, type Assignee, type Priority } from "@/lib/types";

function assigneeName(value: string | null | undefined) {
  return ASSIGNEES.find((a) => a.value === value)?.label ?? "no one";
}

function priorityName(value: string | null | undefined) {
  return PRIORITIES.find((p) => p.value === value)?.label ?? "none";
}

/** "the owner", "the other person", or null when there's no known actor (the auto-archive job, or an unknown account). */
function who(a: CardActivity) {
  return a.actor_person ? personName(a.actor_person) : null;
}

/** One line for the History list, e.g. "the owner moved this to Doing" or "Archived automatically". */
export function historyLine(a: CardActivity): string {
  const name = who(a);
  const d = a.details;

  switch (a.action) {
    case "created":
      return name ? `${name} created this card` : "Card created";
    case "renamed":
      return `${name ?? "Someone"} renamed the card`;
    case "notes_edited":
      return `${name ?? "Someone"} edited the notes`;
    case "status_changed": {
      const to = statusLabel(d.to as Status);
      return name ? `${name} moved this to ${to}` : `Moved to ${to} automatically`;
    }
    case "due_date_changed":
      if (!d.to) return `${name ?? "Someone"} removed the due date`;
      return `${name ?? "Someone"} ${d.from ? "changed" : "set"} the due date to ${shortDate(d.to as string)}`;
    case "assignee_changed":
      if (!d.to) return `${name ?? "Someone"} unassigned this card`;
      return `${name ?? "Someone"} assigned this to ${assigneeName(d.to as Assignee)}`;
    case "priority_changed":
      if (!d.to) return `${name ?? "Someone"} removed the priority`;
      return `${name ?? "Someone"} set the priority to ${priorityName(d.to as Priority)}`;
    case "folder_changed":
      // No old name either when the Area itself was deleted (its cards are cleared after it's gone).
      if (!d.to) return `${name ?? "Someone"} removed this from ${d.from ? `the ${d.from} Area` : "its Area"}`;
      return `${name ?? "Someone"} moved this to the ${d.to} Area`;
    case "obsidian_changed":
      if (d.has && !d.had) return `${name ?? "Someone"} added the Obsidian note link`;
      if (!d.has && d.had) return `${name ?? "Someone"} removed the Obsidian note link`;
      return `${name ?? "Someone"} changed the Obsidian note link`;
    case "drive_changed":
      if (d.has && !d.had) return `${name ?? "Someone"} added the Google Drive link`;
      if (!d.has && d.had) return `${name ?? "Someone"} removed the Google Drive link`;
      return `${name ?? "Someone"} changed the Google Drive link`;
    case "archived":
      return name ? `${name} archived this card` : "Archived automatically";
    case "restored":
      return `${name ?? "Someone"} restored this card`;
    case "step_added":
      return `${name ?? "Someone"} added "${d.title}"`;
    case "step_checked":
      return `${name ?? "Someone"} checked off "${d.title}"`;
    case "step_unchecked":
      return `${name ?? "Someone"} unchecked "${d.title}"`;
    case "step_renamed":
      return `${name ?? "Someone"} renamed a step to "${d.title}"`;
    case "step_deleted":
      return `${name ?? "Someone"} deleted "${d.title}"`;
    case "photo_added":
      return `${name ?? "Someone"} added a photo`;
    case "photo_removed":
      return `${name ?? "Someone"} removed a photo`;
    case "file_added":
      return `${name ?? "Someone"} added "${d.name}"`;
    case "file_removed":
      return `${name ?? "Someone"} removed "${d.name}"`;
    case "shopping_added":
      return `${name ?? "Someone"} added "${d.title}" to the shopping list`;
    case "shopping_checked":
      return `${name ?? "Someone"} bought "${d.title}"`;
    case "shopping_unchecked":
      return `${name ?? "Someone"} unchecked "${d.title}" on the shopping list`;
    case "shopping_removed":
      return `${name ?? "Someone"} removed "${d.title}" from the shopping list`;
    default:
      return "Updated";
  }
}
