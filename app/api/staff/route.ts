import { apiHandler, parseBody } from "@/lib/api/handler";
import { staffCreateSchema } from "@/lib/validations";
import { createStaff, listStaff } from "@/services/staff.service";

export const dynamic = "force-dynamic";
export const GET = apiHandler({ permission: "staff.manage" }, async () => listStaff());
export const POST = apiHandler({ permission: "staff.manage", rateLimit: { key: "staff-create", limit: 20, windowMs: 60_000 } }, async ({ req, auth, ip }) =>
  createStaff(await parseBody(req, staffCreateSchema), auth.userId, ip));
