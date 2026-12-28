"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { maintenanceTone, shortDate, type MaintenanceTone } from "@/lib/dates";
import { countdown, countdownDate, intervalProgress, intervalWord } from "@/lib/maintenance";
import type { MaintenanceItem } from "@/lib/types";
import { BoxIcon, CheckIcon, ClockIcon, HomeIcon, PawIcon, RepeatIcon, TruckIcon } from "./icons";

const CATEGORY = {
  house: { label: "House", Icon: HomeIcon },
  vehicle: { label: "Vehicle", Icon: TruckIcon },
  pet: { label: "Pet", Icon: PawIcon },
  other: { label: "Other", Icon: BoxIcon },
};

const DUE_TEXT: Record<MaintenanceTone, string> = {
  overdue: "text-err",
  soon: "text-warn",
  later: "text-ink",
};

const BAR: Record<MaintenanceTone, string> = {
  overdue: "bg-err",
  soon: "bg-warn",
  later: "bg-accent",
};

export function CategoryIcon({ category, className }: { category: MaintenanceItem["category"]; className?: string }) {
  const { Icon } = CATEGORY[category];
  return <Icon className={className} />;
}

/** The vehicle or pet names on an item: "GMC Sierra", "Bear & Scout". */
export function useItemNames(item: Pick<MaintenanceItem, "vehicle_ids" | "pet_ids">) {
  const { vehicles, pets } = useStore();
  const names = [...vehicles, ...pets]
    .filter((x) => item.vehicle_ids.includes(x.id) || item.pet_ids.includes(x.id))
    .map((x) => x.name);
  return names.length === 2 ? names.join(" & ") : names.join(", ");
}

/** A round lens check. Turns into a green lens with a quick pulse once it's done. */
export function CheckButton({
  done,
  label,
  onToggle,
}: {
  done: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Undo "${label}"` : `Mark "${label}" done`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      className="-m-1 flex size-11 shrink-0 items-center justify-center"
    >
      <span
        className={`flex size-9 items-center justify-center rounded-pill ${
          done ? "check-pop bg-ok text-accent-ink" : "bg-surface/50 border border-line-soft text-muted"
        }`}
      >
        <CheckIcon className="size-4" />
      </span>
    </button>
  );
}

/**
 * One row of the countdown list: category tile, title, countdown
 * and date, repeat interval with a vehicle/pet chip, a bar for how far through the
 * interval it is, and a round check. `justDone` shows "Done today · next Oct 27".
 */
export function MaintenanceRow({
  item,
  justDone = false,
  onToggle,
}: {
  item: MaintenanceItem;
  justDone?: boolean;
  onToggle: () => void;
}) {
  const tone = maintenanceTone(item.next_due);
  const who = useItemNames(item);
  const progress = justDone ? 0 : intervalProgress(item);
  const late = tone === "overdue";

  return (
    <Link href={`/maintenance/${item.id}`} className="flex items-center gap-3 px-3.5 py-3 md:px-4 md:py-3.5">
      <span className="bg-surface/30 border border-line-soft flex size-10 shrink-0 items-center justify-center rounded-lg text-muted">
        <CategoryIcon category={item.category} className="size-5" />
      </span>

      <span className="min-w-0 flex-1">
        <span
          className={`block truncate text-[16px] leading-snug font-semibold ${justDone ? "text-muted" : ""}`}
        >
          {item.title}
        </span>

        {/* Phone: the countdown sits on the second line. */}
        <span className="flex items-center gap-1 text-[13px] font-semibold md:hidden">
          {justDone ? (
            <>
              <span className="text-ok">Done today</span>
              <span className="text-muted">· next {shortDate(item.next_due)}</span>
            </>
          ) : (
            <>
              {late && <ClockIcon className="size-3.5 text-err" />}
              <span className={DUE_TEXT[tone]}>{countdown(item.next_due)}</span>
              <span className="text-muted">· {countdownDate(item.next_due, tone)}</span>
            </>
          )}
        </span>

        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-muted">
          <RepeatIcon className="size-3.5" />
          <span className="shrink-0">{intervalWord(item.interval_count, item.interval_unit)}</span>
          {who && (
            <span className="flex min-w-0 items-center gap-1 rounded-sm bg-ink/8 px-1.5 py-px font-semibold text-ink/80">
              <CategoryIcon category={item.category} className="size-3" />
              <span className="truncate">{who}</span>
            </span>
          )}
        </span>

        <span className="mt-1.5 block h-[3px] overflow-hidden rounded-pill bg-line" aria-hidden>
          <span
            className={`block h-full rounded-pill transition-[width] ${BAR[tone]}`}
            style={{ width: `${progress * 100}%` }}
          />
        </span>
      </span>

      {/* Computer: the countdown sits on the right. */}
      <span className="hidden shrink-0 flex-col items-end text-right md:flex">
        {justDone ? (
          <>
            <span className="text-[13px] font-semibold text-ok">Done today</span>
            <span className="text-[12px] font-semibold text-muted">Next {shortDate(item.next_due)}</span>
          </>
        ) : (
          <>
            <span className={`flex items-center gap-1 text-[13px] font-semibold ${DUE_TEXT[tone]}`}>
              {late && <ClockIcon className="size-3.5" />}
              {countdown(item.next_due)}
            </span>
            <span className="text-[12px] font-semibold text-muted">{countdownDate(item.next_due, tone)}</span>
          </>
        )}
      </span>

      <CheckButton done={justDone} label={item.title} onToggle={onToggle} />
    </Link>
  );
}
