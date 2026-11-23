import { apiHandler, parseQuery } from "@/lib/api/handler";
import { listQuerySchema } from "@/lib/validations";
import { listInvoices } from "@/services/invoice.service";
import { getSettings } from "@/services/settings.service";
import { localRangeToUtc } from "@/lib/time";

export const dynamic = "force-dynamic";

export const GET = apiHandler({ permission: "invoices.view" }, async ({ req }) => {
  const q = parseQuery(req, listQuerySchema);
  let start: Date | undefined, end: Date | undefined;
  if (q.from || q.to) {
    const s = await getSettings();
    ({ start, end } = localRangeToUtc(q.from ?? "2000-01-01", q.to ?? "2999-12-31", s.timezone));
  }
  return listInvoices({ start, end, status: q.status, customer_id: q.customer_id, q: q.q, limit: q.limit, offset: q.offset });
});
