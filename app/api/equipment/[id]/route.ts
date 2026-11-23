import { apiHandler, parseBody } from "@/lib/api/handler";
import { equipmentUpdateSchema, uuid } from "@/lib/validations";
import { getEquipment, updateEquipment } from "@/services/equipment.service";
import { audit } from "@/services/audit.service";

type P = { id: string };

export const GET = apiHandler<P>({ permission: "equipment.view" }, async ({ params }) => getEquipment(uuid.parse(params.id)));

export const PATCH = apiHandler<P>({ permission: "equipment.manage" }, async ({ req, params, auth, ip }) => {
  const id = uuid.parse(params.id);
  const input = await parseBody(req, equipmentUpdateSchema);
  const e = await updateEquipment(id, input);
  await audit({ actorId: auth.userId, action: "equipment.update", entityType: "equipment", entityId: id, details: input, ip });
  return e;
});
