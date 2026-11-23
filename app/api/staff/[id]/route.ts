import { apiHandler, parseBody } from "@/lib/api/handler";
import { staffUpdateSchema, uuid } from "@/lib/validations";
import { updateStaff } from "@/services/staff.service";

export const PATCH = apiHandler<{ id: string }>({ permission: "staff.manage" }, async ({ req, params, auth, ip }) =>
  updateStaff(uuid.parse(params.id), await parseBody(req, staffUpdateSchema), auth.userId, ip));
