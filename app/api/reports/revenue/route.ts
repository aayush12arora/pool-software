import { apiHandler, parseQuery } from "@/lib/api/handler";
import { reportQuerySchema } from "@/lib/validations";
import { buildReport } from "@/services/report.service";
import { AppError } from "@/lib/api/errors";

export const dynamic = "force-dynamic";

export const GET = apiHandler({ permission: "reports.view" }, async ({ req }) => {
  const q = parseQuery(req, reportQuerySchema);
  const days = (new Date(q.to).getTime() - new Date(q.from).getTime()) / 86_400_000;
  if (days > 366) throw new AppError("Report range is limited to one year", 422);
  return buildReport(q.from, q.to, q.group_by);
});
