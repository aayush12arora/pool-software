import { formatCurrency } from "@/lib/billing/money";
import { cn } from "@/lib/utils";

export function Money({ value, className }: { value: number | string | null | undefined; className?: string }) {
  return <span className={cn("tabular", className)}>{formatCurrency(Number(value ?? 0))}</span>;
}
