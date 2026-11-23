import { apiHandler } from "@/lib/api/handler";
import { uuid } from "@/lib/validations";
import { staffActivity } from "@/services/staff.service";

export const dynamic = "force-dynamic";
export const GET = apiHandler<{ id: string }>({ permission: "staff.manage" }, async ({ params }) => staffActivity(uuid.parse(params.id)));
