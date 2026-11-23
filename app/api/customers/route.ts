import { apiHandler, parseBody, parseQuery } from "@/lib/api/handler";
import { customerCreateSchema, customerSearchSchema } from "@/lib/validations";
import { can } from "@/lib/auth/permissions";
import { createCustomer, searchCustomers } from "@/services/customer.service";
import { audit } from "@/services/audit.service";

export const dynamic = "force-dynamic";

export const GET = apiHandler({ permission: "customers.view" }, async ({ req, auth }) => {
  const q = parseQuery(req, customerSearchSchema);
  const res = await searchCustomers({ q: q.q, limit: q.limit, offset: q.offset, withDues: q.with_dues === "true" });
  if (can(auth.role, "customers.contact")) return res;
  return { ...res, rows: res.rows.map((r) => ({ ...r, mobile: r.mobile ? `******${r.mobile.slice(-4)}` : null })) };
});

export const POST = apiHandler({ permission: "customers.create" }, async ({ req, auth, ip }) => {
  const input = await parseBody(req, customerCreateSchema);
  const c = await createCustomer(input, auth.userId);
  await audit({ actorId: auth.userId, action: "customer.create", entityType: "customer", entityId: c.id, ip });
  return c;
});
