import { Badge, type BadgeProps } from "@/components/ui/badge";
import { titleCase } from "@/lib/utils";

type Variant = NonNullable<BadgeProps["variant"]>;

const MAP: Record<string, Variant> = {
  // equipment
  available: "default",
  occupied: "warning",
  payment_pending: "info",
  reserved: "violet",
  maintenance: "destructive",
  disabled: "muted",
  // invoices
  draft: "muted",
  pending: "warning",
  partially_paid: "info",
  paid: "default",
  credit: "violet",
  cancelled: "muted",
  // sessions
  active: "warning",
  ended: "info",
  billed: "info",
  closed: "default",
  // reservations
  booked: "violet",
  checked_in: "default",
  no_show: "destructive",
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return <Badge variant={MAP[status] ?? "secondary"} className={className}>{titleCase(status)}</Badge>;
}

export const EQUIPMENT_STATUS_RING: Record<string, string> = {
  available: "ring-emerald-500/40 hover:ring-emerald-400/70",
  occupied: "ring-amber-500/50",
  payment_pending: "ring-sky-500/50",
  reserved: "ring-violet-500/50",
  maintenance: "ring-red-500/50",
  disabled: "ring-border opacity-60",
};
