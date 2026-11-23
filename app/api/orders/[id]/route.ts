import { apiHandler } from "@/lib/api/handler";
import { uuid } from "@/lib/validations";
import { getOrder } from "@/services/order.service";

export const dynamic = "force-dynamic";
export const GET = apiHandler<{ id: string }>({ permission: "orders.manage" }, async ({ params }) => getOrder(uuid.parse(params.id)));
