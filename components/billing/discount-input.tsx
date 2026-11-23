"use client";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export type DiscountState = { type: "none" | "percent" | "amount"; value: string };

export function toDiscountPayload(d: DiscountState) {
  if (d.type === "none" || !d.value || Number(d.value) <= 0) return { type: "none" as const };
  return { type: d.type, value: Number(d.value) };
}

export function DiscountInput({ value, onChange, maxPercent }: { value: DiscountState; onChange: (d: DiscountState) => void; maxPercent?: number }) {
  return (
    <div className="flex gap-2">
      <Select className="w-36" value={value.type} onChange={(e) => onChange({ type: e.target.value as DiscountState["type"], value: e.target.value === "none" ? "" : value.value })}>
        <option value="none">No discount</option>
        <option value="percent">Percent %</option>
        <option value="amount">Amount ₹</option>
      </Select>
      {value.type !== "none" && (
        <Input type="number" inputMode="decimal" min={0} step="0.01" max={value.type === "percent" ? maxPercent ?? 100 : undefined} value={value.value} onChange={(e) => onChange({ ...value, value: e.target.value })} placeholder={value.type === "percent" ? `max ${maxPercent ?? 100}%` : "₹"} />
      )}
    </div>
  );
}
