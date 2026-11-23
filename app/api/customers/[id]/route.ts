import { apiHandler, parseBody } from "@/lib/api/handler";
import { customerUpdateSchema, uuid } from "@/lib/validations";
import { getCustomerProfile, updateCustomer } from "@/services/customer.service";
import { audit } from "@/services/audit.service";

type P = { id: string };
export const dynamic = "force-dynamic";

export const GET = apiHandler<P>({ permission: "customers.view" }, async ({ params }) => getCustomerProfile(uuid.parse(params.id)));

export const PATCH = apiHandler<P>({ permission: "customers.edit" }, async ({ req, params, auth, ip }) => {
  const id = uuid.parse(params.id);
  const input = await parseBody(req, customerUpdateSchema);
  const c = await updateCustomer(id, input);
  await audit({ actorId: auth.userId, action: "customer.update", entityType: "customer", entityId: id, details: input, ip });
  return c;
});
