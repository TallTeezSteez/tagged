"use client";

// Add an expense by hand (?e=<id> edits one).
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { FinanceExpenseForm } from "@/components/finance/expense-form";
import { useFinance } from "@/lib/finance";
import { useStore } from "@/lib/store";

export default function FinanceAddPage() {
  return (
    <Suspense>
      <Add />
    </Suspense>
  );
}

function Add() {
  const { ready } = useFinance();
  const { loading } = useStore();
  const params = useSearchParams();
  const id = params.get("e");
  // From an Area to-do: ?note=<its name>&todo=<id>&back=<its Area page>.
  const back = params.get("back");
  if (!ready || loading) return null;
  return (
    <FinanceExpenseForm
      key={id ?? "new"}
      mode="add"
      expenseId={id}
      note={params.get("note") ?? ""}
      todoId={params.get("todo")}
      back={back?.startsWith("/") && !back.startsWith("//") ? back : null}
    />
  );
}
