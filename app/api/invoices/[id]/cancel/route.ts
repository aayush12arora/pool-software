import { apiHandler, parseBody } from "@/lib/api/handler";
import { cancelSchema, uuid } from "@/lib/validations";
import { cancelInvoice } from "@/services/invoice.service";

export const POST = apiHandler<{ id: string }>({ permission: "invoices.cancel" }, async ({ req, params, auth, ip }) => {
  const { reason } = await parseBody(req, cancelSchema);
  return cancelInvoice(uuid.parse(params.id), reason, auth.userId, ip);
});
