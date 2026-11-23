"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Receipt } from "lucide-react";
import { apiFetch } from "@/lib/api/client";
import { formatDuration } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { BillBreakdown, type BreakdownData } from "@/components/billing/bill-breakdown";
import { DiscountInput, toDiscountPayload, type DiscountState } from "@/components/billing/discount-input";
import { useSession } from "@/components/layout/session-provider";
import type { BoardEquipment } from "./types";

type Preview = BreakdownData & { duration_minutes: number; billed_minutes: number; rate_label: string; as_of: string };

export function EndSessionDialog({ equipment, onClose, onEnded }: { equipment: BoardEquipment | null; onClose: () => void; onEnded: () => void }) {
  const router = useRouter();
  const { role, club } = useSession();
  const session = equipment?.session ?? null;
  const [discount, setDiscount] = useState<DiscountState>({ type: "none", value: "" });
  const [rounds, setRounds] = useState<string>("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const isRound = session?.pricing_snapshot.pricing_model === "per_round";
  const maxPct = role === "staff" ? club.staffMaxDiscount : 100;

  useEffect(() => {
    if (session) {
      setDiscount({ type: "none", value: "" });
      setRounds(String(session.rounds || (isRound ? 1 : 0)));
    } else setPreview(null);
  }, [session, isRound]);

  useEffect(() => {
    if (!session) return;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const p = await apiFetch<Preview>(`/api/sessions/${session.id}/preview`, {
          method: "POST",
          json: { discount: toDiscountPayload(discount), rounds: isRound ? Number(rounds || 0) : undefined },
        });
        setPreview(p);
      } catch (e) {
        toast.error((e as Error).message);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [session, discount, rounds, isRound]);

  async function end() {
    if (!session) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ invoice: { id: string; invoice_number: string } }>(`/api/sessions/${session.id}/end`, {
        method: "POST",
        json: { discount: toDiscountPayload(discount), rounds: isRound ? Number(rounds || 0) : undefined },
      });
      toast.success(`Invoice ${res.invoice.invoice_number} created`);
      onEnded();
      onClose();
      router.push(`/billing/${res.invoice.id}`);
    } catch (e) {
      toast.error((e as Error).message);
      onEnded();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!session} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{session?.status === "ended" ? "Generate bill" : "End session"} · {equipment?.name}</DialogTitle>
          <DialogDescription>{session?.customer_name} — the final bill is calculated on the server when you confirm.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {isRound && (
            <FormField label="Games played"><Input type="number" min={1} value={rounds} onChange={(e) => setRounds(e.target.value)} /></FormField>
          )}
          <FormField label="Discount" className={isRound ? "" : "sm:col-span-2"} hint={role === "staff" ? `Staff limit: ${club.staffMaxDiscount}%` : undefined}>
            <DiscountInput value={discount} onChange={setDiscount} maxPercent={maxPct} />
          </FormField>
        </div>
        <div className="rounded-lg border bg-background/40 p-4">
          {!preview ? (
            <div className="flex items-center justify-center py-8 text-sm text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Calculating…</div>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>Played: <b className="text-foreground">{formatDuration(preview.duration_minutes)}</b></span>
                <span>Billed: <b className="text-foreground">{formatDuration(preview.billed_minutes)}</b></span>
                <span>Rate: {preview.rate_label}</span>
                {loading && <Loader2 className="h-3 w-3 animate-spin" />}
              </div>
              <BillBreakdown data={preview} />
              <p className="mt-2 text-xs text-muted-foreground">Preview as of now; the final amount uses the exact end time recorded by the server.</p>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Keep playing</Button>
          <Button onClick={end} disabled={busy || !preview}>{busy ? <Loader2 className="animate-spin" /> : <Receipt />} End & create bill</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
