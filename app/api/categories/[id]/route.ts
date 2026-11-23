import { apiHandler, parseBody } from "@/lib/api/handler";
import { gameCategorySchema, uuid } from "@/lib/validations";
import { updateCategory } from "@/services/equipment.service";
import { audit } from "@/services/audit.service";

export const PATCH = apiHandler<{ id: string }>({ permission: "equipment.manage" }, async ({ req, params, auth, ip }) => {
  const id = uuid.parse(params.id);
  const input = await parseBody(req, gameCategorySchema.partial());
  const c = await updateCategory(id, input);
  await audit({ actorId: auth.userId, action: "category.update", entityType: "game_category", entityId: id, details: input, ip });
  return c;
});
