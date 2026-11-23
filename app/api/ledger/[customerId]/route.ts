import { apiHandler } from "@/lib/api/handler";
import { uuid } from "@/lib/validations";
import { getLedger } from "@/services/ledger.service";

export const dynamic = "force-dynamic";
export const GET = apiHandler<{ customerId: string }>({ permission: "ledger.view" }, async ({ params }) => getLedger(uuid.parse(params.customerId)));
