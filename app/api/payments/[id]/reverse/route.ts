import { apiHandler, parseBody } from "@/lib/api/handler";
import { reversePaymentSchema, uuid } from "@/lib/validations";
import { reversePayment } from "@/services/payment.service";

export const POST = apiHandler<{ id: string }>({ permission: "payments.reverse" }, async ({ req, params, auth, ip }) => {
  const { reason } = await parseBody(req, reversePaymentSchema);
  return reversePayment(uuid.parse(params.id), reason, auth, ip);
});
