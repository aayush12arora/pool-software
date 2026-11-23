import { apiHandler } from "@/lib/api/handler";
import { getDashboard } from "@/services/dashboard.service";

export const dynamic = "force-dynamic";
export const GET = apiHandler({ permission: "dashboard.view" }, async () => getDashboard());
