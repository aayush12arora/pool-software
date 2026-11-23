import { apiHandler, parseBody } from "@/lib/api/handler";
import { sessionRoundsSchema, uuid } from "@/lib/validations";
import { updateRounds } from "@/services/session.service";

export const PATCH = apiHandler<{ id: string }>({ permission: "sessions.end" }, async ({ req, params }) => {
  const { rounds } = await parseBody(req, sessionRoundsSchema);
  return updateRounds(uuid.parse(params.id), rounds);
});
