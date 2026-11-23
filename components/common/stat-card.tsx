import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function StatCard({ label, value, icon: Icon, hint, accent = "text-primary", className }: { label: string; value: React.ReactNode; icon?: LucideIcon; hint?: string; accent?: string; className?: string }) {
  return (
    <Card className={cn("p-4", className)}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
          <div className="mt-1.5 truncate text-xl font-semibold tabular sm:text-2xl">{value}</div>
          {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
        </div>
        {Icon && <div className="rounded-lg bg-secondary p-2"><Icon className={cn("h-4 w-4", accent)} /></div>}
      </div>
    </Card>
  );
}
