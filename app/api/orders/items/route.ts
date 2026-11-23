import { apiHandler, parseBody } from "@/lib/api/handler";
import { addItemSchema } from "@/lib/validations";
import { addItem } from "@/services/order.service";

/** Add a product to an active session or an open counter order. */
export const POST = apiHandler({ permission: "orders.manage" }, async ({ req, auth }) => {
  const input = await parseBody(req, addItemSchema);
  return addItem(input, auth.userId);
});
