"use client";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Clock, Coffee, Minus, MoreVertical, Play, Plus, Receipt, Square, User, Wrench } from "lucide-react";
import { estimateSession, describeRate } from "@/lib/billing/engine";
import { apiFetch } from "@/lib/api/client";
import { formatCurrency } from "@/lib/billing/money";
import { cn, formatClock } from "@/lib/utils";
import { formatLocal } from "@/lib/time";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { StatusBadge, EQUIPMENT_STATUS_RING } from "@/components/common/status-badge";
import { useCan, useSession } from "@/components/layout/session-provider";
import type { BoardEquipment } from "./types";
import type { PricingConfig } from "@/lib/billing/types";

export function EquipmentCard({ equipment: e, now, onStart, onEnd, onItems, onChanged }: {
  equipment: BoardEquipment;
  now: number;
  onStart: () => void;
  onEnd: () => void;
  onItems: () => void;
  onChanged: () => void;
}) {
  const { club } = useSession();
  const canStatus = useCan("equipment.status");
  const canCancel = useCan("sessions.cancel");
  const [busy, setBusy] = useState(false);
  const s = e.session;
  const pricing: PricingConfig = s?.pricing_snapshot ?? e;
  const elapsedMs = s ? Math.max(0, now - new Date(s.started_at).getTime()) : 0;
  const est = s && s.status === "active" ? estimateSession(pricing, s.started_at, new Date(now), s.rounds) : null;

  async function setStatus(status: string) {
    let note: string | null = null;
    if (status === "maintenance") note = window.prompt("Maintenance note (optional)") ?? null;
    setBusy(true);
    try {
      await apiFetch(`/api/equipment/${e.id}/status`, { method: "POST", json: { status, note } });
      toast.success(`${e.name} marked ${status.replace("_", " ")}`);
      onChanged();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function changeRounds(delta: number) {
    if (!s) return;
    try {
      await apiFetch(`/api/sessions/${s.id}/rounds`, { method: "PATCH", json: { rounds: Math.max(0, s.rounds + delta) } });
      onChanged();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function cancelSession() {
    if (!s) return;
    const reason = window.prompt("Reason for cancelling this session (no bill will be generated)");
    if (!reason) return;
    try {
      await apiFetch(`/api/sessions/${s.id}/cancel`, { method: "POST", json: { reason } });
      toast.success("Session cancelled");
      onChanged();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <Card className={cn("flex flex-col ring-1 transition-shadow", EQUIPMENT_STATUS_RING[e.status])}>
      <div className="flex items-start justify-between gap-2 p-4 pb-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">{e.name}</div>
          <div className="text-xs text-muted-foreground">{e.category?.name} · {describeRate(pricing)}</div>
        </div>
        <div className="flex items-center gap-1">
          <StatusBadge status={s?.status === "ended" ? "ended" : e.status} />
          {(canStatus || (canCancel && s)) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7" disabled={busy}><MoreVertical /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canStatus && !s && (
                  <>
                    <DropdownMenuLabel>Set status</DropdownMenuLabel>
                    {e.status !== "available" && <DropdownMenuItem onClick={() => setStatus("available")}>Available</DropdownMenuItem>}
                    {e.status !== "reserved" && <DropdownMenuItem onClick={() => setStatus("reserved")}>Reserved</DropdownMenuItem>}
                    {e.status !== "maintenance" && <DropdownMenuItem onClick={() => setStatus("maintenance")}><Wrench /> Maintenance</DropdownMenuItem>}
                    {e.status !== "disabled" && <DropdownMenuItem onClick={() => setStatus("disabled")}>Disable</DropdownMenuItem>}
                  </>
                )}
                {canCancel && s && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-red-400" onClick={cancelSession}>Cancel session</DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <div className="flex-1 px-4 pb-3">
        {s ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm">
              <User className="h-4 w-4 text-muted-foreground" />
              <span className="truncate font-medium">{s.customer_name}</span>
              {s.customer_mobile && <span className="text-xs text-muted-foreground">{s.customer_mobile}</span>}
            </div>
            <div className="rounded-lg bg-secondary/60 p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-muted-foreground"><Clock className="h-4 w-4" /><span className="text-xs">Started {formatLocal(s.started_at, club.timezone, "hh:mm a")}</span></div>
                {s.status === "active" ? <span className="font-mono text-lg font-semibold tabular text-amber-300">{formatClock(elapsedMs)}</span> : <span className="text-xs text-sky-300">Ended — bill pending</span>}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div><div className="text-muted-foreground">Est. game</div><div className="text-sm font-semibold tabular">{est ? formatCurrency(est.charge) : "—"}</div></div>
                <div><div className="text-muted-foreground">F&B</div><div className="text-sm font-semibold tabular">{formatCurrency(s.fnb_total)}</div></div>
              </div>
              {est && <div className="mt-2 border-t border-border/60 pt-2 text-xs text-muted-foreground">Estimated total <span className="float-right text-sm font-semibold text-foreground tabular">{formatCurrency(est.charge + s.fnb_total)}</span></div>}
            </div>
            {pricing.pricing_model === "per_round" && s.status === "active" && (
              <div className="flex items-center justify-between rounded-lg border px-3 py-1.5 text-sm">
                <span className="text-muted-foreground">Games played</span>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => changeRounds(-1)}><Minus /></Button>
                  <span className="w-6 text-center font-semibold tabular">{s.rounds}</span>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => changeRounds(1)}><Plus /></Button>
                </div>
              </div>
            )}
          </div>
        ) : e.pending_invoice ? (
          <div className="space-y-1 rounded-lg bg-sky-500/10 p-3 text-sm">
            <div className="font-medium">{e.pending_invoice.customer_name}</div>
            <div className="text-xs text-muted-foreground">Invoice {e.pending_invoice.invoice_number}</div>
            <div className="text-lg font-semibold tabular text-sky-300">{formatCurrency(e.pending_invoice.balance_due)} due</div>
          </div>
        ) : (
          <div className="flex h-full min-h-[92px] items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
            {e.status === "maintenance" ? (e.maintenance_note || "Under maintenance") : e.status === "disabled" ? "Disabled" : e.status === "reserved" ? "Reserved" : "Ready to play"}
          </div>
        )}
      </div>

      <div className="flex gap-2 border-t p-3">
        {!s && (e.status === "available" || e.status === "reserved") && (
          <Button className="flex-1" onClick={onStart}><Play /> Start</Button>
        )}
        {s && s.status === "active" && (
          <>
            <Button variant="secondary" className="flex-1" onClick={onItems}><Coffee /> F&B</Button>
            <Button variant="destructive" className="flex-1" onClick={onEnd}><Square /> End</Button>
          </>
        )}
        {s && s.status === "ended" && <Button className="flex-1" onClick={onEnd}><Receipt /> Generate bill</Button>}
        {!s && e.pending_invoice && (
          <Button asChild className="flex-1" variant="secondary"><Link href={`/billing/${e.pending_invoice.id}`}><Receipt /> Collect payment</Link></Button>
        )}
        {!s && !e.pending_invoice && e.status === "payment_pending" && <Button className="flex-1" variant="outline" disabled>Payment pending</Button>}
        {!s && (e.status === "maintenance" || e.status === "disabled") && <Button className="flex-1" variant="outline" disabled>Unavailable</Button>}
      </div>
    </Card>
  );
}
