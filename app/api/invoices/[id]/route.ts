import { apiHandler } from "@/lib/api/handler";
import { uuid } from "@/lib/validations";
import { getInvoiceDetail } from "@/services/invoice.service";
import { getSettings } from "@/services/settings.service";
import { upiLinkFor } from "@/services/payment.service";

export const dynamic = "force-dynamic";

export const GET = apiHandler<{ id: string }>({ permission: "invoices.view" }, async ({ params }) => {
  const [detail, settings] = await Promise.all([getInvoiceDetail(uuid.parse(params.id)), getSettings()]);
  return { ...detail, upi_uri: upiLinkFor(settings, detail.invoice) };
});
