"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Save, Trash2, Upload } from "lucide-react";
import { apiFetch } from "@/lib/api/client";
import { isValidUpiId } from "@/lib/payments/upi";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { FormField } from "@/components/ui/form-field";
import type { ClubSettings, PaymentMethod } from "@/types/db";

type Section = "club" | "billing" | "payments" | "receipts";

const FIELDS: Record<Section, (keyof ClubSettings)[]> = {
  club: ["club_name", "address", "phone", "email", "gstin", "currency", "timezone", "operating_hours_per_day"],
  billing: ["tax_enabled", "tax_name", "tax_rate", "total_rounding", "staff_max_discount_percent", "invoice_prefix", "release_equipment_on", "allow_negative_stock"],
  payments: ["upi_enabled", "upi_id", "upi_merchant_name", "qr_mode", "enabled_payment_methods", "staff_can_verify_upi", "gateway_provider", "gateway_key_id"],
  receipts: ["receipt_header", "receipt_footer", "receipt_paper"],
};

function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2.5">
      <div><div className="text-sm font-medium">{label}</div>{hint && <div className="text-xs text-muted-foreground">{hint}</div>}</div>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}

export function ClubSettingsForm({ section, settings, canManage, onSaved }: { section: Section; settings: ClubSettings; canManage: boolean; onSaved: () => void }) {
  const [v, setV] = useState<ClubSettings>(settings);
  const [busy, setBusy] = useState(false);
  useEffect(() => setV(settings), [settings]);
  const set = <K extends keyof ClubSettings>(k: K, val: ClubSettings[K]) => setV((s) => ({ ...s, [k]: val }));
  const ro = !canManage;

  async function save() {
    setBusy(true);
    try {
      const patch = Object.fromEntries(FIELDS[section].map((k) => [k, v[k] ?? null]));
      await apiFetch("/api/settings", { method: "PATCH", json: patch });
      toast.success("Settings saved");
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadLogo(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    try {
      await apiFetch("/api/settings/logo", { method: "POST", body: fd });
      toast.success("Logo updated");
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function uploadPaymentQr(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const s = await apiFetch<ClubSettings>("/api/settings/payment-qr", { method: "POST", body: fd });
      set("payment_qr_url", s.payment_qr_url);
      set("qr_mode", "uploaded");
      toast.success("QR uploaded. It now shows on every bill.");
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function removePaymentQr() {
    try {
      await apiFetch("/api/settings/payment-qr", { method: "DELETE" });
      toast.success("Uploaded QR removed");
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const toggleMethod = (m: PaymentMethod, on: boolean) =>
    set("enabled_payment_methods", on ? [...new Set([...v.enabled_payment_methods, m])] : v.enabled_payment_methods.filter((x) => x !== m));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base capitalize">{section} settings</CardTitle>
        {ro && <CardDescription>Only the owner can change these settings.</CardDescription>}
      </CardHeader>
      <CardContent>
        <fieldset disabled={ro} className="grid gap-4 sm:grid-cols-2">
          {section === "club" && (
            <>
              <FormField label="Club name" className="sm:col-span-2"><Input value={v.club_name} onChange={(e) => set("club_name", e.target.value)} /></FormField>
              <FormField label="Logo" className="sm:col-span-2">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {v.logo_url && <img src={v.logo_url} alt="" className="h-12 w-12 rounded-lg object-cover" />}
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent"><Upload className="h-4 w-4" /> Upload (PNG/JPG/WebP, ≤1MB)
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0])} disabled={ro} />
                  </label>
                </div>
              </FormField>
              <FormField label="Address" className="sm:col-span-2"><Textarea rows={2} value={v.address ?? ""} onChange={(e) => set("address", e.target.value)} /></FormField>
              <FormField label="Phone"><Input value={v.phone ?? ""} onChange={(e) => set("phone", e.target.value)} /></FormField>
              <FormField label="Email"><Input value={v.email ?? ""} onChange={(e) => set("email", e.target.value)} /></FormField>
              <FormField label="GSTIN"><Input value={v.gstin ?? ""} onChange={(e) => set("gstin", e.target.value.toUpperCase())} /></FormField>
              <FormField label="Currency"><Select value={v.currency} onChange={(e) => set("currency", e.target.value)}><option value="INR">INR (₹)</option></Select></FormField>
              <FormField label="Timezone" hint="IANA name, e.g. Asia/Kolkata"><Input value={v.timezone} onChange={(e) => set("timezone", e.target.value)} /></FormField>
              <FormField label="Operating hours per day" hint="Used for utilisation reports"><Input type="number" min={1} max={24} value={v.operating_hours_per_day} onChange={(e) => set("operating_hours_per_day", Number(e.target.value))} /></FormField>
            </>
          )}
          {section === "billing" && (
            <>
              <div className="sm:col-span-2"><Toggle label="Charge tax" hint="Applied on (subtotal − discount)" checked={v.tax_enabled} onChange={(x) => set("tax_enabled", x)} disabled={ro} /></div>
              <FormField label="Tax name"><Input value={v.tax_name} onChange={(e) => set("tax_name", e.target.value)} /></FormField>
              <FormField label="Tax rate %"><Input type="number" step="0.01" value={v.tax_rate} onChange={(e) => set("tax_rate", Number(e.target.value))} /></FormField>
              <FormField label="Bill total rounding"><Select value={v.total_rounding} onChange={(e) => set("total_rounding", e.target.value as ClubSettings["total_rounding"])}><option value="none">No rounding (paise)</option><option value="nearest_rupee">Nearest rupee</option></Select></FormField>
              <FormField label="Staff max discount %"><Input type="number" min={0} max={100} value={v.staff_max_discount_percent} onChange={(e) => set("staff_max_discount_percent", Number(e.target.value))} /></FormField>
              <FormField label="Invoice prefix" hint={`Next: ${v.invoice_prefix}${String(v.invoice_counter + 1).padStart(6, "0")}`}><Input value={v.invoice_prefix} onChange={(e) => set("invoice_prefix", e.target.value)} /></FormField>
              <FormField label="Free equipment when…" hint="Workflow after a session ends">
                <Select value={v.release_equipment_on} onChange={(e) => set("release_equipment_on", e.target.value as ClubSettings["release_equipment_on"])}>
                  <option value="payment">…the bill is settled (shows Payment Pending)</option>
                  <option value="invoice">…the bill is generated</option>
                </Select>
              </FormField>
              <div className="sm:col-span-2"><Toggle label="Allow negative stock" hint="Off: sales are blocked when a tracked product is out of stock" checked={v.allow_negative_stock} onChange={(x) => set("allow_negative_stock", x)} disabled={ro} /></div>
              <p className="text-xs text-muted-foreground sm:col-span-2">Per-equipment rates, minimum duration, increments and rounding are configured in the Equipment tab.</p>
            </>
          )}
          {section === "payments" && (
            <>
              <div className="sm:col-span-2"><Toggle label="Show UPI QR on bills" checked={v.upi_enabled} onChange={(x) => set("upi_enabled", x)} disabled={ro} /></div>
              <FormField label="UPI ID (VPA)" error={v.upi_id && !isValidUpiId(v.upi_id) ? "Invalid UPI ID" : undefined}><Input value={v.upi_id ?? ""} onChange={(e) => set("upi_id", e.target.value.trim())} placeholder="club@okhdfcbank" /></FormField>
              <FormField label="Merchant name (shown in UPI apps)"><Input value={v.upi_merchant_name ?? ""} onChange={(e) => set("upi_merchant_name", e.target.value)} /></FormField>
              <div className="space-y-3 rounded-lg border p-3 sm:col-span-2">
                <div>
                  <div className="text-sm font-medium">QR shown to customers on the bill</div>
                  <div className="text-xs text-muted-foreground">Appears on the payment screen after a session ends, in customer display mode, and on the bill link customers open on their phone.</div>
                </div>
                <Select value={v.qr_mode} onChange={(e) => set("qr_mode", e.target.value as ClubSettings["qr_mode"])}>
                  <option value="dynamic">Automatic QR from my UPI ID: exact bill amount pre-filled (recommended)</option>
                  <option value="uploaded" disabled={!v.payment_qr_url}>My own uploaded QR image: customer types the amount</option>
                </Select>
                <div className="flex flex-wrap items-center gap-3">
                  {v.payment_qr_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={v.payment_qr_url} alt="Uploaded payment QR" className="h-28 w-28 rounded-lg bg-white object-contain p-1" />
                  )}
                  <div className="flex flex-col gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent">
                      <Upload className="h-4 w-4" /> {v.payment_qr_url ? "Replace QR image" : "Upload my QR image"} (PNG/JPG/WebP, max 2 MB)
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={ro} onChange={(e) => e.target.files?.[0] && uploadPaymentQr(e.target.files[0])} />
                    </label>
                    {v.payment_qr_url && <Button type="button" variant="ghost" size="sm" className="justify-start text-red-400" onClick={removePaymentQr}><Trash2 /> Remove uploaded QR</Button>}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">Tip: crop the image to just the QR square, e.g. a photo or screenshot of your PhonePe / GPay / Paytm business QR. A printed QR has no amount in it, so customers must type the amount themselves.</p>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <div className="text-sm font-medium">Payment methods enabled</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(["cash", "upi", "card", "credit"] as PaymentMethod[]).map((m) => (
                    <Toggle key={m} label={m === "credit" ? "Credit / udhaar" : m.toUpperCase()} checked={v.enabled_payment_methods.includes(m)} onChange={(x) => toggleMethod(m, x)} disabled={ro} />
                  ))}
                </div>
              </div>
              <div className="sm:col-span-2"><Toggle label="Staff may confirm UPI payments" hint="Off: only managers/owner can mark UPI as received" checked={v.staff_can_verify_upi} onChange={(x) => set("staff_can_verify_upi", x)} disabled={ro} /></div>
              <FormField label="Payment gateway"><Select value={v.gateway_provider} onChange={(e) => set("gateway_provider", e.target.value as ClubSettings["gateway_provider"])}><option value="none">None (manual verification)</option><option value="razorpay">Razorpay (webhook)</option></Select></FormField>
              <FormField label="Gateway key id (public)"><Input value={v.gateway_key_id ?? ""} onChange={(e) => set("gateway_key_id", e.target.value)} /></FormField>
              <p className="text-xs text-muted-foreground sm:col-span-2">Gateway secrets are never stored here — set RAZORPAY_WEBHOOK_SECRET in the server environment and point the webhook to /api/payments/webhook/razorpay.</p>
            </>
          )}
          {section === "receipts" && (
            <>
              <FormField label="Receipt header" className="sm:col-span-2"><Input value={v.receipt_header ?? ""} onChange={(e) => set("receipt_header", e.target.value)} /></FormField>
              <FormField label="Receipt footer / thank-you" className="sm:col-span-2"><Textarea rows={2} value={v.receipt_footer} onChange={(e) => set("receipt_footer", e.target.value)} /></FormField>
              <FormField label="Thermal paper size"><Select value={v.receipt_paper} onChange={(e) => set("receipt_paper", e.target.value as ClubSettings["receipt_paper"])}><option value="80mm">80 mm</option><option value="58mm">58 mm</option></Select></FormField>
              <p className="text-xs text-muted-foreground sm:col-span-2">Contact details on receipts come from the Club tab (address, phone, email, GSTIN).</p>
            </>
          )}
        </fieldset>
        {canManage && <div className="mt-5 flex justify-end"><Button onClick={save} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save />} Save</Button></div>}
      </CardContent>
    </Card>
  );
}
