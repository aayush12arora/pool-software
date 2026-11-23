import { apiHandler } from "@/lib/api/handler";
import { uuid } from "@/lib/validations";
import { cancelOrder } from "@/services/order.service";

export const POST = apiHandler<{ id: string }>({ permission: "orders.manage" }, async ({ params, auth }) => cancelOrder(uuid.parse(params.id), auth.userId));
