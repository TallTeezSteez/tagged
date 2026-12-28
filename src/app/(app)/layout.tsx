import { AppShell } from "@/components/app-shell";
import { Notices } from "@/components/notices";
import { ShortcutsHelp } from "@/components/shortcuts-help";
import { DataProvider } from "@/lib/store";
import { WorkBoardProvider } from "@/lib/work-board";
import { BoardsProvider } from "@/lib/boards";
import { FinanceProvider } from "@/lib/finance";
import { MealsProvider } from "@/lib/meals";
import { FocusProvider } from "@/lib/focus";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <DataProvider>
      {/* the owner's private Work board data; it stays asleep (and for the other person, forever) until needed. */}
      <WorkBoardProvider>
        {/* Your own boards (made from the menu); missing tables just mean no boards. */}
        <BoardsProvider>
          {/* Finance: only the two people get rows; hidden for anyone else or before its migration. */}
          <FinanceProvider>
            {/* Meals: shared; hidden until its migration is applied. */}
            <MealsProvider>
              {/* Pomodoro, Habits and Countdowns: each person's own; hidden until their migration. */}
              <FocusProvider>
                <AppShell>{children}</AppShell>
                <ShortcutsHelp />
                {/* Tagged's own messages and "Are you sure?" window, in place of browser pop-ups. */}
                <Notices />
              </FocusProvider>
            </MealsProvider>
          </FinanceProvider>
        </BoardsProvider>
      </WorkBoardProvider>
    </DataProvider>
  );
}
