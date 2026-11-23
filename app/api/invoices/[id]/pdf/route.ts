import { apiHandler } from "@/lib/api/handler";
import { uuid } from "@/lib/validations";
import { getInvoiceDetail } from "@/services/invoice.service";
import { getSettings } from "@/services/settings.service";
import { renderInvoicePdf } from "@/lib/pdf/invoice-pdf";

export const runtime = "nodejs";

export const GET = apiHandler<{ id: string }>({ permission: "invoices.view" }, async ({ params }) => {
  const [detail, settings] = await Promise.all([getInvoiceDetail(uuid.parse(params.id)), getSettings()]);
  const bytes = await renderInvoicePdf({ ...detail, settings });
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${detail.invoice.invoice_number.replace(/[^A-Za-z0-9\-]/g, "_")}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
});
