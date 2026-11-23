import { apiHandler, parseBody } from "@/lib/api/handler";
import { productUpdateSchema, uuid } from "@/lib/validations";
import { stockMovements, updateProduct } from "@/services/product.service";

type P = { id: string };

export const GET = apiHandler<P>({ permission: "inventory.adjust" }, async ({ params }) => ({ movements: await stockMovements(uuid.parse(params.id)) }));

export const PATCH = apiHandler<P>({ permission: "products.manage" }, async ({ req, params, auth }) => {
  const input = await parseBody(req, productUpdateSchema);
  return updateProduct(uuid.parse(params.id), input, auth.userId);
});
