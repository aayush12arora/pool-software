"use client";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/api/client";
import { calculateGamingCharge, describeRate } from "@/lib/billing/engine";
import { formatCurrency, fromPaise } from "@/lib/billing/money";
import type { PricingConfig, PricingModel, RateConfiguration, RoundingPolicy } from "@/lib/billing/types";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import type { Equipment, GameCategory } from "@/types/db";

const MODELS: { value: PricingModel; label: string; help: string }[] = [
  { value: "hourly", label: "Hourly", help: "Rate per hour, prorated by billing increment." },
  { value: "per_minute", label: "Per minute", help: "Fixed price per minute." },
  { value: "fixed_package", label: "Fixed time package", help: "Price per time slot, e.g. ₹100 per 15 min; extra slots are added." },
  { value: "per_round", label: "Per game / round", help: "Price per game; staff count games during the session." },
  { value: "custom", label: "Base + overtime", help: "Fixed price for the first N minutes, then an hourly rate." },
];

interface FormState {
  name: string; category_id: string; equipment_type: string; description: string; pricing_model: PricingModel;
  hourly_rate: string; per_session_rate: string; minimum_duration: string; billing_increment: string; rounding_policy: RoundingPolicy;
  per_minute_rate: string; package_minutes: string; base_minutes: string; base_price: string; overtime_hourly_rate: string; grace_minutes: string; sort_order: string;
}

const s = (v: unknown) => (v === undefined || v === null ? "" : String(v));

function toForm(e: Equipment | null, categories: GameCategory[]): FormState {
  const rc = e?.rate_configuration ?? {};
  return {
    name: e?.name ?? "", category_id: e?.category_id ?? categories[0]?.id ?? "", equipment_type: e?.equipment_type ?? "table", description: e?.description ?? "",
    pricing_model: e?.pricing_model ?? "hourly", hourly_rate: s(e?.hourly_rate ?? ""), per_session_rate: s(e?.per_session_rate ?? ""),
    minimum_duration: s(e?.minimum_duration ?? 0), billing_increment: s(e?.billing_increment ?? 1), rounding_policy: e?.rounding_policy ?? "up",
    per_minute_rate: s(rc.per_minute_rate), package_minutes: s(rc.package_minutes), base_minutes: s(rc.base_minutes), base_price: s(rc.base_price),
    overtime_hourly_rate: s(rc.overtime_hourly_rate), grace_minutes: s(rc.grace_minutes), sort_order: s(e?.sort_order ?? 0),
  };
}

function toPayload(f: FormState) {
  const n = (x: string) => (x === "" ? undefined : Number(x));
  const rc: RateConfiguration = {};
  if (f.pricing_model === "per_minute" && f.per_minute_rate) rc.per_minute_rate = Number(f.per_minute_rate);
  if (f.pricing_model === "fixed_package" && f.package_minutes) rc.package_minutes = Number(f.package_minutes);
  if (f.pricing_model === "custom") {
    rc.base_minutes = n(f.base_minutes);
    rc.base_price = n(f.base_price);
    if (f.overtime_hourly_rate) rc.overtime_hourly_rate = Number(f.overtime_hourly_rate);
  }
  if (f.grace_minutes) rc.grace_minutes = Number(f.grace_minutes);
  return {
    name: f.name, category_id: f.category_id, equipment_type: f.equipment_type || "table", description: f.description || null,
    pricing_model: f.pricing_model, hourly_rate: Number(f.hourly_rate || 0), per_session_rate: Number(f.per_session_rate || 0),
    minimum_duration: Number(f.minimum_duration || 0), billing_increment: Number(f.billing_increment || 1), rounding_policy: f.rounding_policy,
    rate_configuration: rc, sort_order: Number(f.sort_order || 0),
  };
}

export function EquipmentDialog({ open, onClose, equipment, categories, onSaved }: { open: boolean; onClose: () => void; equipment: Equipment | null; categories: GameCategory[]; onSaved: () => void }) {
  const [f, setF] = useState<FormState>(() => toForm(equipment, categories));
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setF(toForm(equipment, categories)); }, [open, equipment, categories]);
  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  const preview = useMemo(() => {
    try {
      const p = toPayload(f);
      const cfg: PricingConfig = { ...p, equipment_name: p.name || "Game" };
      const start = new Date("2026-01-01T10:00:00Z");
      return { label: describeRate(cfg), rows: [10, 25, 45, 60, 75, 90, 120].map((m) => ({ m, charge: fromPaise(calculateGamingCharge(cfg, start, new Date(start.getTime() + m * 60000), 2).chargePaise) })) };
    } catch {
      return null;
    }
  }, [f]);

  async function save() {
    setBusy(true);
    try {
      await apiFetch(equipment ? `/api/equipment/${equipment.id}` : "/api/equipment", { method: equipment ? "PATCH" : "POST", json: toPayload(f) });
      toast.success(equipment ? "Equipment updated" : "Equipment added");
      onSaved();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const m = f.pricing_model;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{equipment ? `Edit ${equipment.name}` : "Add equipment"}</DialogTitle>
          <DialogDescription>Rate changes apply to new sessions; running sessions keep the price they started with.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 md:grid-cols-[1fr_220px]">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Name"><Input value={f.name} onChange={set("name")} /></FormField>
            <FormField label="Game category"><Select value={f.category_id} onChange={set("category_id")}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></FormField>
            <FormField label="Type"><Select value={f.equipment_type} onChange={set("equipment_type")}><option value="table">Table</option><option value="machine">Machine</option><option value="court">Court / lane</option><option value="other">Other</option></Select></FormField>
            <FormField label="Display order"><Input type="number" value={f.sort_order} onChange={set("sort_order")} /></FormField>
            <FormField label="Description" className="sm:col-span-2"><Input value={f.description} onChange={set("description")} /></FormField>
            <FormField label="Pricing model" className="sm:col-span-2" hint={MODELS.find((x) => x.value === m)?.help}>
              <Select value={m} onChange={set("pricing_model")}>{MODELS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</Select>
            </FormField>
            {(m === "hourly") && <FormField label="Hourly rate (₹)"><Input type="number" step="0.01" value={f.hourly_rate} onChange={set("hourly_rate")} /></FormField>}
            {m === "per_minute" && <FormField label="Rate per minute (₹)"><Input type="number" step="0.01" value={f.per_minute_rate} onChange={set("per_minute_rate")} /></FormField>}
            {m === "fixed_package" && (
              <>
                <FormField label="Package price (₹)"><Input type="number" step="0.01" value={f.per_session_rate} onChange={set("per_session_rate")} /></FormField>
                <FormField label="Package length (minutes)"><Input type="number" value={f.package_minutes} onChange={set("package_minutes")} /></FormField>
              </>
            )}
            {m === "per_round" && <FormField label="Price per game (₹)"><Input type="number" step="0.01" value={f.per_session_rate} onChange={set("per_session_rate")} /></FormField>}
            {m === "custom" && (
              <>
                <FormField label="Base price (₹)"><Input type="number" step="0.01" value={f.base_price} onChange={set("base_price")} /></FormField>
                <FormField label="Base covers (minutes)"><Input type="number" value={f.base_minutes} onChange={set("base_minutes")} /></FormField>
                <FormField label="Overtime hourly rate (₹)"><Input type="number" step="0.01" value={f.overtime_hourly_rate} onChange={set("overtime_hourly_rate")} /></FormField>
              </>
            )}
            {m !== "per_round" && (
              <>
                <FormField label="Minimum billing (minutes)"><Input type="number" value={f.minimum_duration} onChange={set("minimum_duration")} /></FormField>
                {m !== "fixed_package" && (
                  <FormField label="Billing increment (minutes)" hint="1 = exact per-minute prorating; 15 / 30 / 60 for blocks">
                    <Select value={f.billing_increment} onChange={set("billing_increment")}>{[1, 5, 10, 15, 30, 60].map((x) => <option key={x} value={x}>{x === 1 ? "1 (per minute)" : x}</option>)}</Select>
                  </FormField>
                )}
                <FormField label="Rounding"><Select value={f.rounding_policy} onChange={set("rounding_policy")}><option value="up">Round up (any started block)</option><option value="nearest">Nearest block</option><option value="down">Round down (completed blocks)</option></Select></FormField>
                <FormField label="Grace minutes" hint="Minutes forgiven before the next block (round-up only)"><Input type="number" value={f.grace_minutes} onChange={set("grace_minutes")} /></FormField>
              </>
            )}
          </div>
          <div className="rounded-lg border bg-background/40 p-3 text-sm">
            <div className="mb-2 font-medium">Price preview</div>
            {preview ? (
              <>
                <div className="mb-2 text-xs text-muted-foreground">{preview.label}{m === "per_round" && " (2 games)"}</div>
                {preview.rows.map((r) => <div key={r.m} className="flex justify-between py-0.5"><span className="text-muted-foreground">{r.m} min</span><span className="tabular">{formatCurrency(r.charge)}</span></div>)}
              </>
            ) : <div className="text-xs text-muted-foreground">Fill in the rates to preview.</div>}
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save} disabled={busy}>{busy && <Loader2 className="animate-spin" />} Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
