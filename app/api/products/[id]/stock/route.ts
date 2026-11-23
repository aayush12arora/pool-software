import { apiHandler, parseBody } from "@/lib/api/handler";
import { stockAdjustSchema, uuid } from "@/lib/validations";
import { adjustStock } from "@/services/product.service";

export const POST = apiHandler<{ id: string }>({ permission: "inventory.adjust" }, async ({ req, params, auth }) => {
  const input = await parseBody(req, stockAdjustSchema);
  return adjustStock(uuid.parse(params.id), input, auth.userId);
});
