"use client";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Banknote, CreditCard, Loader2, Plus, Smartphone, Trash2, Wallet } from "lucide-react";
import { apiFetch, newIdempotencyKey } from "@/lib/api/client";
import { formatCurrency, fromPaise } from "@/lib/billing/money";
import { validateSplitPayment, type PaymentMethod } from "@/lib/payments/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

const ICON = { cash: Banknote, upi: Smartphone, card: CreditCard, credit: Wallet } as const;
const LABEL: Record<PaymentMethod, string> = { cash: "Cash", upi: "UPI (verified)", card: "Card", credit: "Credit / Udhaar" };

interface LineState {
  method: PaymentMethod;
  amount: string;
  reference: string;
}

/**
 * Split / partial payment entry. All lines are submitted atomically with a
 * single idempotency key, so double-taps can never double-charge.
 */
export function PaymentForm({ invoiceId, balanceDue, hasCustomer, methods, canVerifyUpi, onRecorded }: {
  invoiceId: string;
  balanceDue: number;
  hasCustomer: boolean;
  methods: PaymentMethod[];
  canVerifyUpi: boolean;
  onRecorded: () => void;
}) {
  const allowed = methods.filter((m) => (m === "upi" ? canVerifyUpi : true) && (m === "credit" ? hasCustomer : true));
  const [lines, setLines] = useState<LineState[]>([{ method: allowed[0] ?? "cash", amount: balanceDue.toFixed(2), reference: "" }]);
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);

  const parsed = lines.map((l) => ({ method: l.method, amount: Number(l.amount || 0), reference: l.reference || null }));
  const v = useMemo(() => validateSplitPayment(parsed, balanceDue, { hasCustomer, enabledMethods: methods }), [JSON.stringify(parsed), balanceDue, hasCustomer, methods]); // eslint-disable-line react-hooks/exhaustive-deps
  const upiMissingRef = lines.some((l) => l.method === "upi" && l.reference.trim().length < 4);

  function update(i: number, patch: Partial<LineState>) {
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  }

  function addLine() {
    const remaining = fromPaise(v.remainingPaise);
    const used = new Set(lines.map((l) => l.method));
    const next = allowed.find((m) => !used.has(m)) ?? allowed[0] ?? "cash";
    setLines((ls) => [...ls, { method: next, amount: remaining > 0 ? remaining.toFixed(2) : "", reference: "" }]);
  }

  async function submit() {
    if (!v.ok) return toast.error(v.errors[0]);
    if (upiMissingRef) return toast.error("Enter the UPI transaction reference (UTR) after checking the merchant account");
    setBusy(true);
    try {
      await apiFetch("/api/payments", { method: "POST", json: { invoice_id: invoiceId, splits: parsed, idempotency_key: key } });
      toast.success("Payment recorded");
      setKey(newIdempotencyKey());
      onRecorded();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {lines.map((l, i) => {
        const Icon = ICON[l.method];
        return (
          <div key={i} className="space-y-2 rounded-lg border bg-background/40 p-3">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Icon className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Select className="pl-9" value={l.method} onChange={(e) => update(i, { method: e.target.value as PaymentMethod })}>
                  {allowed.map((m) => <option key={m} value={m}>{LABEL[m]}</option>)}
                </Select>
              </div>
              <Input className="w-32 text-right tabular" type="number" inputMode="decimal" min={0} step="0.01" value={l.amount} onChange={(e) => update(i, { amount: e.target.value })} />
              {lines.length > 1 && <Button variant="ghost" size="icon" className="h-10 w-10" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 /></Button>}
            </div>
            {(l.method === "upi" || l.method === "card") && (
              <Input placeholder={l.method === "upi" ? "UPI transaction ref / UTR (required)" : "Card approval / last 4 (optional)"} value={l.reference} onChange={(e) => update(i, { reference: e.target.value })} />
            )}
            {l.method === "upi" && <p className="text-xs text-amber-300/90">Confirm the exact amount is credited in the merchant / bank app before recording. Screenshots are not proof.</p>}
            {l.method === "credit" && <p className="text-xs text-violet-300/90">This amount is added to the customer&apos;s udhaar ledger — it is not collected money.</p>}
          </div>
        );
      })}
      <div className="flex items-center justify-between text-sm">
        <Button variant="ghost" size="sm" onClick={addLine} disabled={lines.length >= 4 || v.remainingPaise <= 0}><Plus /> Split payment</Button>
        <span className="text-muted-foreground">Remaining after this: <b className="text-foreground tabular">{formatCurrency(fromPaise(v.remainingPaise))}</b></span>
      </div>
      {!v.ok && lines.some((l) => l.amount) && <p className="text-xs text-red-400">{v.errors[0]}</p>}
      <Button size="lg" className="w-full" onClick={submit} disabled={busy || !v.ok || upiMissingRef}>
        {busy && <Loader2 className="animate-spin" />} Record {formatCurrency(fromPaise(v.totalPaise))}
      </Button>
      {allowed.length < methods.length && (
        <p className="text-xs text-muted-foreground">
          {!hasCustomer && methods.includes("credit") && "Credit needs a registered customer. "}
          {!canVerifyUpi && methods.includes("upi") && "UPI confirmation requires manager approval."}
        </p>
      )}
    </div>
  );
}
