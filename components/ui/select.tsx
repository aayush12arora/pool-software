import * as React from "react";
import { cn } from "@/lib/utils";

/** Native select styled to match inputs (best UX on tablets/phones). */
const Select = React.forwardRef<HTMLSelectElement, React.ComponentProps<"select">>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      "flex h-10 w-full rounded-md border border-input bg-background/60 px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 [&>option]:bg-popover",
      className,
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = "Select";
export { Select };
