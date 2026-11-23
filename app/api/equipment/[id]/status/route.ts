import { apiHandler, parseBody } from "@/lib/api/handler";
import { equipmentStatusSchema, uuid } from "@/lib/validations";
import { setEquipmentStatus } from "@/services/equipment.service";
import { audit } from "@/services/audit.service";

export const POST = apiHandler<{ id: string }>({ permission: "equipment.status" }, async ({ req, params, auth, ip }) => {
  const id = uuid.parse(params.id);
  const { status, note } = await parseBody(req, equipmentStatusSchema);
  const e = await setEquipmentStatus(id, status, note);
  await audit({ actorId: auth.userId, action: "equipment.status", entityType: "equipment", entityId: id, details: { status, note }, ip });
  return e;
});
