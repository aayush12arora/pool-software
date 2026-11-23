import { apiHandler } from "@/lib/api/handler";
import { uuid } from "@/lib/validations";
import { getSession } from "@/services/session.service";

export const dynamic = "force-dynamic";
export const GET = apiHandler<{ id: string }>({ permission: "sessions.view" }, async ({ params }) => getSession(uuid.parse(params.id)));
