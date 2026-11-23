import * as React from "react";
import { Label } from "./label";
import { cn } from "@/lib/utils";

export function FormField({ label, error, hint, htmlFor, className, children }: { label: string; error?: string; hint?: string; htmlFor?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? <p className="text-xs text-red-400">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
