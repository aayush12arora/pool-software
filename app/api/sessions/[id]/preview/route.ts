import { apiHandler, parseBody } from "@/lib/api/handler";
import { endSessionSchema, uuid } from "@/lib/validations";
import { previewSessionBill } from "@/services/session.service";

/** Server-calculated bill preview (does not end the session). */
export const POST = apiHandler<{ id: string }>({ permission: "sessions.view" }, async ({ req, params }) => {
  const input = await parseBody(req, endSessionSchema);
  return previewSessionBill(uuid.parse(params.id), input.discount, input.rounds);
});
