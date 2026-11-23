import { apiHandler, parseBody } from "@/lib/api/handler";
import { cancelSchema, uuid } from "@/lib/validations";
import { cancelSession } from "@/services/session.service";

export const POST = apiHandler<{ id: string }>({ permission: "sessions.cancel" }, async ({ req, params, auth, ip }) => {
  const { reason } = await parseBody(req, cancelSchema);
  return cancelSession(uuid.parse(params.id), reason, auth.userId, ip);
});
