"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/api/client";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";

export function AdjustmentDialog({ open, onClose, customerId, onDone }: { open: boolean; onClose: () => void; customerId: string; onDone: () => void }) {
  const [type, setType] = useState<"adjustment_debit" | "adjustment_credit">("adjustment_credit");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try {
      await apiFetch("/api/ledger/adjustment", { method: "POST", json: { customer_id: customerId, type, amount: Number(amount), description } });
      toast.success("Adjustment recorded");
      setAmount("");
      setDescription("");
      onDone();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ledger adjustment</DialogTitle>
          <DialogDescription>Corrections are recorded as new ledger entries; existing entries are never edited.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <FormField label="Type">
            <Select value={type} onChange={(e) => setType(e.target.value as typeof type)}>
              <option value="adjustment_credit">Reduce dues (write-off / correction)</option>
              <option value="adjustment_debit">Increase dues (correction)</option>
            </Select>
          </FormField>
          <FormField label="Amount"><Input type="number" step="0.01" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} /></FormField>
          <FormField label="Reason"><Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Required" /></FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy || !(Number(amount) > 0) || description.trim().length < 3}>{busy && <Loader2 className="animate-spin" />} Save adjustment</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
