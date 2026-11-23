import { apiHandler, parseBody } from "@/lib/api/handler";
import { productCategorySchema } from "@/lib/validations";
import { createProductCategory, listProductCategories } from "@/services/product.service";

export const GET = apiHandler({ permission: "products.view" }, async () => listProductCategories());
export const POST = apiHandler({ permission: "products.manage" }, async ({ req }) => createProductCategory(await parseBody(req, productCategorySchema)));
