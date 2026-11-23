import { apiHandler, parseBody } from "@/lib/api/handler";
import { createOrderSchema } from "@/lib/validations";
import { createStandaloneOrder, listOpenOrders } from "@/services/order.service";

export const dynamic = "force-dynamic";

/** Open counter (standalone) orders. */
export const GET = apiHandler({ permission: "orders.manage" }, async () => listOpenOrders());

export const POST = apiHandler({ permission: "orders.manage" }, async ({ req, auth }) => {
  const input = await parseBody(req, createOrderSchema);
  return createStandaloneOrder(input, auth.userId);
});
