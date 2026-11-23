import { apiHandler, parseBody } from "@/lib/api/handler";
import { gameCategorySchema } from "@/lib/validations";
import { createCategory, listCategories } from "@/services/equipment.service";
import { audit } from "@/services/audit.service";

export const GET = apiHandler({ permission: "equipment.view" }, async ({ req }) => {
  const all = new URL(req.url).searchParams.get("all") === "true";
  return listCategories(all);
});

export const POST = apiHandler({ permission: "equipment.manage" }, async ({ req, auth, ip }) => {
  const input = await parseBody(req, gameCategorySchema);
  const c = (await createCategory({ ...input, description: input.description ?? null })) as { id: string };
  await audit({ actorId: auth.userId, action: "category.create", entityType: "game_category", entityId: c.id, details: input, ip });
  return c;
});
