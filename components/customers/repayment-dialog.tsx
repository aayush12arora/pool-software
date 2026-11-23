"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { apiFetch, newIdempotencyKey } from "@/lib/api/client";
import { formatCurrency } from "@/lib/billing/money";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";

export function RepaymentDialog({ open, onClose, customer, balance, onDone }: { open: boolean; onClose: () => void; customer: { id: string; full_name: string }; balance: number; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "upi" | "card">("cash");
  const [reference, setReference] = useState("");
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setAmount(balance.toFixed(2));
      setMethod("cash");
      setReference("");
      setKey(newIdempotencyKey());
    }
  }, [open, balance]);

  async function submit() {
    setBusy(true);
    try {
      await apiFetch("/api/ledger/repayment", { method: "POST", json: { customer_id: customer.id, amount: Number(amount), method, reference: reference || null, idempotency_key: key } });
      toast.success("Repayment recorded");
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
          <DialogTitle>Record repayment</DialogTitle>
          <DialogDescription>{customer.full_name} owes {formatCurrency(balance)}. Partial repayments are allowed.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Amount"><Input type="number" inputMode="decimal" step="0.01" min={0} max={balance} value={amount} onChange={(e) => setAmount(e.target.value)} /></FormField>
          <FormField label="Method">
            <Select value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
              <option value="cash">Cash</option>
              <option value="upi">UPI (verified)</option>
              <option value="card">Card</option>
            </Select>
          </FormField>
          {method !== "cash" && (
            <FormField label={method === "upi" ? "UPI reference / UTR" : "Card reference"} className="sm:col-span-2">
              <Input value={reference} onChange={(e) => setReference(e.target.value)} />
            </FormField>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy || !(Number(amount) > 0) || Number(amount) > balance + 1e-9}>{busy && <Loader2 className="animate-spin" />} Record {formatCurrency(Number(amount) || 0)}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
