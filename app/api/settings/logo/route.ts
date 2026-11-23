import { apiHandler } from "@/lib/api/handler";
import { AppError } from "@/lib/api/errors";
import { db } from "@/services/db";
import { updateSettings } from "@/services/settings.service";
import { audit } from "@/services/audit.service";

const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export const POST = apiHandler({ permission: "settings.manage" }, async ({ req, auth, ip }) => {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("No file uploaded", 422);
  const ext = TYPES[file.type];
  if (!ext) throw new AppError("Logo must be PNG, JPEG or WebP", 422);
  if (file.size > 1024 * 1024) throw new AppError("Logo must be smaller than 1 MB", 422);
  const path = `logo-${Date.now()}.${ext}`;
  const { error } = await db().storage.from("branding").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (error) throw new AppError("Upload failed. Ensure the 'branding' storage bucket exists.", 500);
  const { data } = db().storage.from("branding").getPublicUrl(path);
  const s = await updateSettings({ logo_url: data.publicUrl }, auth.userId);
  await audit({ actorId: auth.userId, action: "settings.logo", entityType: "club_settings", entityId: "1", ip });
  return s;
});
