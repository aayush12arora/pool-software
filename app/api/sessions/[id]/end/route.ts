import { apiHandler, parseBody } from "@/lib/api/handler";
import { endSessionSchema, uuid } from "@/lib/validations";
import { endSessionAndInvoice } from "@/services/session.service";

/** End the session (server timestamp) and generate its invoice. Safe to retry. */
export const POST = apiHandler<{ id: string }>({ permission: "sessions.end" }, async ({ req, params, auth, ip }) => {
  const input = await parseBody(req, endSessionSchema);
  return endSessionAndInvoice(uuid.parse(params.id), input, auth, ip);
});
