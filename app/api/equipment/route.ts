import { apiHandler, parseBody } from "@/lib/api/handler";
import { equipmentCreateSchema } from "@/lib/validations";
import { createEquipment, getEquipmentBoard } from "@/services/equipment.service";
import { audit } from "@/services/audit.service";

export const dynamic = "force-dynamic";

/** Live equipment board: every equipment with its running session. */
export const GET = apiHandler({ permission: "equipment.view" }, async () => getEquipmentBoard());

export const POST = apiHandler({ permission: "equipment.manage" }, async ({ req, auth, ip }) => {
  const input = await parseBody(req, equipmentCreateSchema);
  const e = await createEquipment(input);
  await audit({ actorId: auth.userId, action: "equipment.create", entityType: "equipment", entityId: e.id, details: input, ip });
  return e;
});
