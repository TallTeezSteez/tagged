"use client";

// Habits: src/components/focus/habits.tsx.
import { Suspense } from "react";
import { FocusPage } from "@/components/focus/parts";
import { HabitsScreen } from "@/components/focus/habits";

export default function HabitsPage() {
  return (
    <FocusPage icon="habits" tone="text-green" title="Habits" bare>
      <Suspense>
        <HabitsScreen />
      </Suspense>
    </FocusPage>
  );
}
