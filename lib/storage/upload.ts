import "server-only";
import { AppError } from "@/lib/api/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";

const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/**
 * Validate an uploaded image and store it in a public Supabase Storage bucket.
 * Runs server-side with the service role; returns the public URL.
 */
export async function uploadImage(form: FormData, bucket: string, prefix: string, maxBytes: number): Promise<string> {
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("No file uploaded", 422);
  const ext = TYPES[file.type];
  if (!ext) throw new AppError("Image must be PNG, JPEG or WebP", 422);
  if (file.size > maxBytes) throw new AppError(`Image must be smaller than ${Math.round(maxBytes / 1024 / 1024)} MB`, 422);
  const path = `${prefix}-${Date.now()}.${ext}`;
  const storage = getAdminSupabase().storage.from(bucket);
  const { error } = await storage.upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (error) throw new AppError(`Upload failed. Make sure the '${bucket}' storage bucket exists (see README).`, 500);
  return storage.getPublicUrl(path).data.publicUrl;
}
