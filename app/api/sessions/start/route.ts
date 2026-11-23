import { apiHandler, parseBody } from "@/lib/api/handler";
import { can } from "@/lib/auth/permissions";
import { forbidden } from "@/lib/api/errors";
import { startSessionSchema } from "@/lib/validations";
import { startSession } from "@/services/session.service";

export const POST = apiHandler({ permission: "sessions.start", rateLimit: { key: "session-start", limit: 60, windowMs: 60_000 } }, async ({ req, auth, ip }) => {
  const input = await parseBody(req, startSessionSchema);
  if (input.create_customer && !can(auth.role, "customers.create")) throw forbidden();
  return startSession(input, auth, ip);
});
