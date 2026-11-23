import { apiHandler } from "@/lib/api/handler";
import { listActiveSessions } from "@/services/session.service";

export const dynamic = "force-dynamic";
export const GET = apiHandler({ permission: "sessions.view" }, async () => listActiveSessions());
