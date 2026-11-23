import { apiHandler, parseBody, parseQuery } from "@/lib/api/handler";
import { listQuerySchema, recordPaymentSchema } from "@/lib/validations";
import { listPayments, recordPayments } from "@/services/payment.service";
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
  return listPayments({ start, end, method: q.method, customer_id: q.customer_id, limit: q.limit, offset: q.offset });
});

/** Record a (split) payment — cash, card, credit; UPI requires a verified UTR. */
export const POST = apiHandler({ permission: "payments.record", rateLimit: { key: "payments", limit: 60, windowMs: 60_000 } }, async ({ req, auth, ip }) => {
  const input = await parseBody(req, recordPaymentSchema);
  return recordPayments(input, auth, ip);
});
