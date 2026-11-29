import "server-only";
import type { ClubSettings } from "@/types/db";
import { db, num, unwrapOne } from "./db";

export async function getSettings(): Promise<ClubSettings> {
  const s = unwrapOne(await db().from("club_settings").select("*").eq("id", 1).maybeSingle(), "Club settings") as unknown as ClubSettings;
  return { ...s, tax_rate: num(s.tax_rate), staff_max_discount_percent: num(s.staff_max_discount_percent), invoice_counter: num(s.invoice_counter), operating_hours_per_day: num(s.operating_hours_per_day) } as ClubSettings;
}

/** Fields safe to expose on public (unauthenticated) payment pages. */
export function publicSettings(s: ClubSettings) {
  return {
    club_name: s.club_name,
    logo_url: s.logo_url,
    address: s.address,
    phone: s.phone,
    gstin: s.gstin,
    timezone: s.timezone,
    upi_enabled: s.upi_enabled,
    payment_qr_url: s.payment_qr_url,
    qr_mode: s.qr_mode,
    receipt_footer: s.receipt_footer,
  };
}

export async function updateSettings(patch: Partial<ClubSettings>, actorId: string): Promise<ClubSettings> {
  const { invoice_counter: _ignored, ...safe } = patch as ClubSettings;
  void _ignored;
  unwrapOne(await db().from("club_settings").update({ ...safe, updated_by: actorId }).eq("id", 1).select().maybeSingle(), "Club settings");
  return getSettings();
}
