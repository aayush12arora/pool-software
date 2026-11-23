import { apiHandler, parseBody } from "@/lib/api/handler";
import { ledgerAdjustmentSchema } from "@/lib/validations";
import { addAdjustment } from "@/services/ledger.service";

export const POST = apiHandler({ permission: "ledger.adjust" }, async ({ req, auth, ip }) => addAdjustment(await parseBody(req, ledgerAdjustmentSchema), auth.userId, ip));
