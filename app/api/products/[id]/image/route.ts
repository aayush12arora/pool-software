import { apiHandler } from "@/lib/api/handler";
import { uuid } from "@/lib/validations";
import { uploadImage } from "@/lib/storage/upload";
import { updateProduct } from "@/services/product.service";

type P = { id: string };

/** Upload / replace a product photo (owner). */
export const POST = apiHandler<P>({ permission: "products.manage" }, async ({ req, params, auth }) => {
  const id = uuid.parse(params.id);
  const url = await uploadImage(await req.formData(), "product-images", id, 2 * 1024 * 1024);
  return updateProduct(id, { image_url: url }, auth.userId);
});

/** Remove a product photo (owner). */
export const DELETE = apiHandler<P>({ permission: "products.manage" }, async ({ params, auth }) =>
  updateProduct(uuid.parse(params.id), { image_url: null }, auth.userId));
