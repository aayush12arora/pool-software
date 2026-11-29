import { apiHandler } from "@/lib/api/handler";
import { uploadImage } from "@/lib/storage/upload";
import { updateSettings } from "@/services/settings.service";
import { audit } from "@/services/audit.service";

export const POST = apiHandler({ permission: "settings.manage" }, async ({ req, auth, ip }) => {
  const url = await uploadImage(await req.formData(), "branding", "logo", 1024 * 1024);
  const s = await updateSettings({ logo_url: url }, auth.userId);
  await audit({ actorId: auth.userId, action: "settings.logo", entityType: "club_settings", entityId: "1", ip });
  return s;
});
