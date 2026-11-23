import { apiHandler, parseQuery } from "@/lib/api/handler";
import { sessionListSchema } from "@/lib/validations";
import { listSessions } from "@/services/session.service";
import { getSettings } from "@/services/settings.service";
import { localRangeToUtc } from "@/lib/time";

export const dynamic = "force-dynamic";

export const GET = apiHandler({ permission: "sessions.view" }, async ({ req }) => {
  const q = parseQuery(req, sessionListSchema);
  let start: Date | undefined, end: Date | undefined;
  if (q.from || q.to) {
    const s = await getSettings();
    const r = localRangeToUtc(q.from ?? "2000-01-01", q.to ?? "2999-12-31", s.timezone);
    start = r.start;
    end = r.end;
  }
  return listSessions({ ...q, start, end });
});
