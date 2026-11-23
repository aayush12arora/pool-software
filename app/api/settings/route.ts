import { apiHandler, parseBody } from "@/lib/api/handler";
import { can } from "@/lib/auth/permissions";
import { settingsSchema } from "@/lib/validations";
import { getSettings, updateSettings } from "@/services/settings.service";
import { audit } from "@/services/audit.service";

export const dynamic = "force-dynamic";

export const GET = apiHandler({ permission: "settings.view" }, async ({ auth }) => {
  const s = await getSettings();
  return { ...s, can_manage: can(auth.role, "settings.manage") };
});

export const PATCH = apiHandler({ permission: "settings.manage" }, async ({ req, auth, ip }) => {
  const input = await parseBody(req, settingsSchema);
  const s = await updateSettings(input as never, auth.userId);
  await audit({ actorId: auth.userId, action: "settings.update", entityType: "club_settings", entityId: "1", details: input, ip });
  return s;
});
