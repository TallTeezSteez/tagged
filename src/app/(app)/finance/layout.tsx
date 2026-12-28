import { FinanceLockGate } from "@/components/finance/lock";

// Every Finance page sits behind the Finance lock (a PIN, or Face ID on a remembered device).
export default function FinanceLayout({ children }: LayoutProps<"/finance">) {
  return <FinanceLockGate>{children}</FinanceLockGate>;
}
