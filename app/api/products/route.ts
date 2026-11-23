import { apiHandler, parseBody } from "@/lib/api/handler";
import { can } from "@/lib/auth/permissions";
import { productSchema } from "@/lib/validations";
import { createProduct, listProducts } from "@/services/product.service";

export const dynamic = "force-dynamic";

export const GET = apiHandler({ permission: "products.view" }, async ({ req, auth }) => {
  const all = new URL(req.url).searchParams.get("all") === "true";
  return listProducts({ includeInactive: all && can(auth.role, "products.manage"), includeCost: can(auth.role, "reports.financial") });
});

export const POST = apiHandler({ permission: "products.manage" }, async ({ req, auth }) => {
  const input = await parseBody(req, productSchema);
  return createProduct(input, auth.userId);
});
