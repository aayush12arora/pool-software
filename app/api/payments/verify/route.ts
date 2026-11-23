import { apiHandler, parseBody } from "@/lib/api/handler";
import { verifyUpiSchema } from "@/lib/validations";
import { verifyUpiPayment } from "@/services/payment.service";

/**
 * Manual UPI verification: an authorised staff member confirms that the
 * exact amount has been credited in the club's merchant/bank account and
 * records the UPI transaction reference (UTR). Never driven by the customer.
 */
export const POST = apiHandler({ permission: "payments.record", rateLimit: { key: "payments-verify", limit: 30, windowMs: 60_000 } }, async ({ req, auth, ip }) => {
  const input = await parseBody(req, verifyUpiSchema);
  return verifyUpiPayment(input, auth, ip);
});
