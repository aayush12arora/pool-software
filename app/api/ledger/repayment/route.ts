import { apiHandler, parseBody } from "@/lib/api/handler";
import { forbidden } from "@/lib/api/errors";
import { canVerifyUpi } from "@/lib/auth/permissions";
import { repaymentSchema } from "@/lib/validations";
import { recordRepayment } from "@/services/ledger.service";
import { getSettings } from "@/services/settings.service";
import { AppError } from "@/lib/api/errors";

export const POST = apiHandler({ permission: "ledger.repayment", rateLimit: { key: "repayment", limit: 30, windowMs: 60_000 } }, async ({ req, auth, ip }) => {
  const input = await parseBody(req, repaymentSchema);
  if (input.method === "upi") {
    const s = await getSettings();
    if (!canVerifyUpi(auth.role, s.staff_can_verify_upi)) throw forbidden("You are not allowed to confirm UPI payments");
    if (!input.reference) throw new AppError("Enter the UPI transaction reference (UTR)", 422, "VALIDATION");
  }
  return recordRepayment(input, auth.userId, ip);
});
