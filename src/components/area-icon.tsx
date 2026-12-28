"use client";

import { useState } from "react";
import type { Folder } from "@/lib/types";
import { workColor } from "@/lib/work-board";
import { FolderIcon, SearchIcon } from "./icons";
import { Sheet } from "./sheet";

// Written out in full so Tailwind finds them.
const SIZES = { 14: "size-3.5", 18: "size-4.5", 20: "size-5", 24: "size-6", 30: "size-[30px]", 34: "size-8.5" } as const;

/** An Area's emoji, or the folder icon if it doesn't have one. `size` is in pixels. */
export function AreaIcon({
  folder,
  size = 20,
  className = "",
}: {
  folder: Pick<Folder, "emoji"> | undefined;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  if (!folder?.emoji) return <FolderIcon className={`${SIZES[size]} ${className}`} />;
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center leading-none"
      style={{ width: size, height: size, fontSize: size * 0.9 }}
    >
      {folder.emoji}
    </span>
  );
}

// Each emoji with the words the search box matches (its group's name counts too,
// so "hunting" finds the whole hunting row).
const GROUPS: { name: string; emojis: [string, string][] }[] = [
  {
    name: "home house",
    emojis: [
      ["🏠", "house"], ["🛋️", "couch living room furniture"], ["🛏️", "bed bedroom"],
      ["🍳", "kitchen cooking pan"], ["🛁", "bath bathroom tub"], ["🧺", "laundry basket"],
      ["🧹", "cleaning broom"], ["🪴", "plant houseplant"],
    ],
  },
  {
    name: "yard garden tools",
    emojis: [
      ["🌳", "tree"], ["🌷", "flower tulip"], ["🏡", "house home"],
      ["🔨", "hammer build repair"], ["🔧", "wrench fix repair"], ["🪚", "saw woodworking"],
      ["🎨", "paint art"], ["💡", "light bulb idea electric"],
    ],
  },
  {
    name: "vehicles travel",
    emojis: [
      ["🚗", "car"], ["🚙", "suv car"], ["🛻", "truck pickup"], ["🚲", "bike bicycle"],
      ["🗺️", "map trip"], ["🏖️", "beach vacation"], ["✈️", "plane flight trip"],
      ["🧳", "luggage suitcase trip"],
    ],
  },
  {
    name: "hunting outdoors",
    emojis: [
      ["🦌", "deer buck elk"], ["🏹", "bow archery arrow"], ["🎯", "target shooting range"],
      ["🐻", "bear"], ["🦃", "turkey"], ["🦆", "duck waterfowl"],
      ["🌲", "pine tree forest woods"], ["⛺", "tent camping"],
      ["🥾", "boots hiking"], ["🔭", "scope telescope binoculars"],
      ["🏕️", "camping campsite"], ["🎣", "fishing rod"], ["🐟", "fish fishing"],
      ["🔥", "fire campfire"], ["🧭", "compass navigation"], ["🪓", "axe firewood wood"],
    ],
  },
  {
    name: "family life",
    emojis: [
      ["🐶", "dog pet"], ["🐱", "cat pet"], ["👶", "baby kid"], ["💍", "ring wedding"],
      ["🎉", "party celebration"], ["🎄", "christmas tree holiday"],
      ["🎁", "gift present birthday"], ["🛒", "shopping cart groceries"],
    ],
  },
  {
    name: "media video",
    emojis: [
      ["▶️", "youtube play channel"], ["🎬", "film movie youtube channel editing"], ["🎥", "camera filming youtube"],
      ["📹", "video camera vlog youtube"], ["📺", "tv television youtube channel"], ["🎙️", "microphone podcast audio"],
      ["📷", "photo camera photography"], ["🎧", "headphones music audio"],
    ],
  },
  {
    name: "other",
    emojis: [
      ["💰", "money budget finance"], ["📋", "clipboard list"], ["💻", "computer laptop work"],
      ["📚", "books reading school"], ["💪", "fitness gym strong"], ["🏃", "running exercise"],
      ["🩺", "health doctor medical"], ["❤️", "heart love"],
    ],
  },
];

/** The emojis whose words (or group name) contain every word searched for. */
function searchEmojis(query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return GROUPS.flatMap((g) =>
    g.emojis
      .filter(([, w]) => words.every((q) => `${g.name} ${w}`.includes(q)))
      .map(([e]) => e),
  );
}

/** First character (as you'd see it) of what was typed, so "🏠🏠" becomes "🏠". */
function firstCharacter(text: string) {
  const [first] = new Intl.Segmenter().segment(text.trim());
  return first?.segment ?? "";
}

export function EmojiSheet({
  folder,
  onClose,
  onSave,
}: {
  folder: Pick<Folder, "name" | "emoji">;
  onClose: () => void;
  onSave: (emoji: string | null) => void;
}) {
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState("");
  const shown = searchEmojis(query);

  function choose(emoji: string | null) {
    onSave(emoji);
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={`Icon for ${folder.name}`}>
      <label className="mb-3 flex items-center gap-2 rounded-lg border border-line bg-panel px-4 focus-within:border-accent">
        <SearchIcon className="size-5 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search, like deer or tools"
          aria-label="Search emojis"
          className="min-w-0 flex-1 bg-transparent py-3 text-base outline-none"
        />
      </label>
      {shown.length === 0 && (
        <p className="py-6 text-center text-muted">No matches. You can type any emoji below.</p>
      )}
      <div className="grid grid-cols-8 gap-1">
        {shown.map((e) => (
          <button
            key={e}
            type="button"
            aria-label={e}
            onClick={() => choose(e)}
            className={`flex aspect-square items-center justify-center rounded-lg text-[26px] ${
              folder.emoji === e ? "bg-well ring-2 ring-accent" : "active:bg-well"
            }`}
          >
            {e}
          </button>
        ))}
      </div>

      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const emoji = firstCharacter(typed);
          if (emoji) choose(emoji);
        }}
      >
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Or type any emoji"
          aria-label="Type any emoji"
          className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-4 py-3 text-base outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={!typed.trim()}
          className="bg-accent hover:bg-accent-hover text-accent-ink rounded-md px-4 font-semibold"
        >
          Use
        </button>
      </form>

      {folder.emoji && (
        <button
          type="button"
          onClick={() => choose(null)}
          className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg font-semibold text-muted"
        >
          <FolderIcon className="size-5" /> Use the folder icon instead
        </button>
      )}
    </Sheet>
  );
}

/** A Work Area's mark: its emoji like a Personal Area (since 2026-10-13), or its color dot
 *  if it has no emoji yet. `dot` is the dot's classes (size and rounding) where it's shown. */
export function WorkAreaMark({
  area,
  size = 14,
  dot = "size-2.5 rounded-pill",
}: {
  area: { color: string; emoji?: string | null } | undefined;
  size?: keyof typeof SIZES;
  dot?: string;
}) {
  if (!area) return null;
  if (area.emoji) return <AreaIcon folder={{ emoji: area.emoji }} size={size} />;
  return <span style={{ background: workColor(area.color) }} className={`shrink-0 ${dot}`} />;
}
