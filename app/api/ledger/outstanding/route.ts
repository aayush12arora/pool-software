import { apiHandler } from "@/lib/api/handler";
import { outstandingSummary } from "@/services/ledger.service";

export const dynamic = "force-dynamic";
export const GET = apiHandler({ permission: "ledger.view" }, async () => outstandingSummary());
