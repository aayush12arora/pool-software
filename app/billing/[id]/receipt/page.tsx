import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/session";
import { uuid } from "@/lib/validations";
import { getInvoiceDetail } from "@/services/invoice.service";
import { getSettings } from "@/services/settings.service";
import { ThermalReceipt } from "@/components/billing/thermal-receipt";
import { PrintControls } from "@/components/billing/print-controls";

export const dynamic = "force-dynamic";
export const metadata = { title: "Receipt" };

export default async function ReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ paper?: string; auto?: string }> }) {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");
  const { id } = await params;
  const sp = await searchParams;
  const parsed = uuid.safeParse(id);
  if (!parsed.success) redirect("/invoices");
  const [detail, settings] = await Promise.all([getInvoiceDetail(parsed.data), getSettings()]);
  const paper = sp.paper === "58mm" || sp.paper === "80mm" ? sp.paper : settings.receipt_paper;
  return (
    <div className="min-h-screen bg-neutral-200 py-6 print:bg-white print:py-0">
      <PrintControls paper={paper} invoiceId={detail.invoice.id} />
      <div className="flex justify-center">
        <ThermalReceipt {...detail} settings={settings} paper={paper} />
      </div>
      <style>{`@media print { @page { size: ${paper} auto; margin: 0; } }`}</style>
    </div>
  );
}
