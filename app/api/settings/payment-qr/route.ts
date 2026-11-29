import { apiHandler } from "@/lib/api/handler";
import { uploadImage } from "@/lib/storage/upload";
import { updateSettings } from "@/services/settings.service";
import { audit } from "@/services/audit.service";

/** Upload the club's own payment QR image (owner). */
export const POST = apiHandler({ permission: "settings.manage" }, async ({ req, auth, ip }) => {
  const url = await uploadImage(await req.formData(), "branding", "payment-qr", 2 * 1024 * 1024);
  const s = await updateSettings({ payment_qr_url: url, qr_mode: "uploaded" }, auth.userId);
  await audit({ actorId: auth.userId, action: "settings.payment_qr", entityType: "club_settings", entityId: "1", ip });
  return s;
});

/** Remove the uploaded QR and go back to the per-bill UPI QR (owner). */
export const DELETE = apiHandler({ permission: "settings.manage" }, async ({ auth, ip }) => {
  const s = await updateSettings({ payment_qr_url: null, qr_mode: "dynamic" }, auth.userId);
  await audit({ actorId: auth.userId, action: "settings.payment_qr_removed", entityType: "club_settings", entityId: "1", ip });
  return s;
});
