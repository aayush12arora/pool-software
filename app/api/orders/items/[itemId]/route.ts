import { apiHandler, parseBody } from "@/lib/api/handler";
import { itemQuantitySchema, uuid } from "@/lib/validations";
import { setItemQuantity } from "@/services/order.service";

type P = { itemId: string };

export const PATCH = apiHandler<P>({ permission: "orders.manage" }, async ({ req, params, auth }) => {
  const { quantity } = await parseBody(req, itemQuantitySchema);
  return setItemQuantity(uuid.parse(params.itemId), quantity, auth.userId);
});

export const DELETE = apiHandler<P>({ permission: "orders.manage" }, async ({ params, auth }) => setItemQuantity(uuid.parse(params.itemId), 0, auth.userId));
