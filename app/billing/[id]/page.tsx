import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/session";
import { uuid } from "@/lib/validations";
import { getInvoiceDetail } from "@/services/invoice.service";
import { getSettings } from "@/services/settings.service";
import { upiLinkFor } from "@/services/payment.service";
import { PaymentScreen } from "@/components/billing/payment-screen";
import { canVerifyUpi, can } from "@/lib/auth/permissions";
import { publicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payment" };

export default async function BillingPage({ params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");
  const { id } = await params;
  const parsed = uuid.safeParse(id);
  if (!parsed.success) redirect("/invoices");
  const [detail, settings] = await Promise.all([getInvoiceDetail(parsed.data), getSettings()]);
  return (
    <PaymentScreen
      initial={{ ...detail, upi_uri: upiLinkFor(settings, detail.invoice) }}
      club={{ name: settings.club_name, logoUrl: settings.logo_url, timezone: settings.timezone, upiId: settings.upi_id, upiEnabled: settings.upi_enabled, qrMode: settings.qr_mode, paymentQrUrl: settings.payment_qr_url, receiptPaper: settings.receipt_paper, methods: settings.enabled_payment_methods }}
      perms={{ canVerifyUpi: canVerifyUpi(auth.role, settings.staff_can_verify_upi), canRecord: can(auth.role, "payments.record"), canReverse: can(auth.role, "payments.reverse"), canCancel: can(auth.role, "invoices.cancel") }}
      publicUrl={`${publicEnv.appUrl}/payment/${detail.invoice.public_token}`}
    />
  );
}
