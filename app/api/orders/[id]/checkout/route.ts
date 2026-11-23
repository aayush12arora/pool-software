import { apiHandler, parseBody } from "@/lib/api/handler";
import { checkoutSchema, uuid } from "@/lib/validations";
import { checkoutOrder } from "@/services/order.service";

export const POST = apiHandler<{ id: string }>({ permission: "invoices.create" }, async ({ req, params, auth, ip }) => {
  const input = await parseBody(req, checkoutSchema);
  return checkoutOrder(uuid.parse(params.id), input, auth, ip);
});
