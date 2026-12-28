"use client";

// Scan receipt straight into Finance.
import { FinanceExpenseForm } from "@/components/finance/expense-form";
import { useFinance } from "@/lib/finance";

export default function FinanceScanPage() {
  const { ready } = useFinance();
  if (!ready) return null;
  return <FinanceExpenseForm mode="scan" />;
}
