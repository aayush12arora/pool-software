import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { ClubSettings, Invoice, InvoiceItem, Payment } from "@/types/db";
import { formatLocal } from "@/lib/time";
import { formatDuration } from "@/lib/utils";
import { publicEnv } from "@/lib/env";

/**
 * Fetch the club logo for embedding. Only URLs on the project's own Supabase
 * host are fetched (no arbitrary server-side requests). PNG/JPEG only —
 * standard PDF readers can't embed WebP, so those are skipped.
 */
async function loadLogo(url: string | null): Promise<{ bytes: Uint8Array; kind: "png" | "jpg" } | null> {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (!publicEnv.supabaseUrl || u.host !== new URL(publicEnv.supabaseUrl).host) return null;
    const res = await fetch(u, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > 2 * 1024 * 1024) return null;
    if (bytes[0] === 0x89 && bytes[1] === 0x50) return { bytes, kind: "png" };
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return { bytes, kind: "jpg" };
    return null;
  } catch {
    return null;
  }
}

// Standard PDF fonts are WinAnsi-only: use "Rs." and strip unsupported glyphs.
const money = (n: number) => `Rs. ${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const safe = (s: string | null | undefined) => (s ?? "").replace(/[^\x20-\x7E]/g, "").trim();

export async function renderInvoicePdf(d: { invoice: Invoice; items: InvoiceItem[]; payments: Payment[]; settings: ClubSettings }): Promise<Uint8Array> {
  const { invoice: inv, items, payments, settings } = d;
  const tz = settings.timezone;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Invoice ${inv.invoice_number}`);
  pdf.setProducer(safe(settings.club_name));
  const page = pdf.addPage([595.28, 841.89]); // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const green = rgb(0.02, 0.59, 0.41);
  const grey = rgb(0.4, 0.4, 0.45);
  let y = 800;
  const L = 50, R = 545;

  const text = (p: PDFPage, t: string, x: number, yy: number, f: PDFFont = font, size = 10, color = rgb(0.1, 0.1, 0.12)) =>
    p.drawText(safe(t), { x, y: yy, size, font: f, color });
  const right = (t: string, x: number, yy: number, f: PDFFont = font, size = 10) => text(page, t, x - f.widthOfTextAtSize(safe(t), size), yy, f, size);

  let L0 = L;
  const logo = await loadLogo(settings.logo_url);
  if (logo) {
    try {
      const img = logo.kind === "png" ? await pdf.embedPng(logo.bytes) : await pdf.embedJpg(logo.bytes);
      const scale = Math.min(44 / img.height, 88 / img.width);
      page.drawImage(img, { x: L, y: y - 44 * 0.45, width: img.width * scale, height: img.height * scale });
      L0 = L + img.width * scale + 10;
    } catch {
      /* unreadable image: ignore */
    }
  }
  text(page, settings.club_name, L0, y, bold, 18, green);
  right("INVOICE", R, y, bold, 18);
  y -= 18;
  for (const line of [settings.address, settings.phone && `Phone: ${settings.phone}`, settings.gstin && `GSTIN: ${settings.gstin}`].filter(Boolean) as string[]) {
    text(page, line, L0, y, font, 9, grey);
    y -= 12;
  }
  let ry = 782;
  for (const [k, v] of [["Invoice #", inv.invoice_number], ["Date", formatLocal(inv.created_at, tz)], ["Status", inv.status.replace("_", " ").toUpperCase()]]) {
    right(`${k}: ${v}`, R, ry, font, 9);
    ry -= 12;
  }
  y = Math.min(y, ry) - 14;
  page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.5, color: grey });
  y -= 18;

  text(page, "Bill to", L, y, bold, 10);
  if (inv.equipment_name) text(page, "Session", 320, y, bold, 10);
  y -= 14;
  text(page, inv.customer_name, L, y);
  if (inv.equipment_name) text(page, `${inv.equipment_name} (${inv.category_name ?? ""})`, 320, y);
  y -= 12;
  if (inv.customer_mobile) text(page, inv.customer_mobile, L, y, font, 9, grey);
  if (inv.session_start) text(page, `Start: ${formatLocal(inv.session_start, tz)}`, 320, y, font, 9, grey);
  y -= 12;
  if (inv.session_end) text(page, `End: ${formatLocal(inv.session_end, tz)}`, 320, y, font, 9, grey);
  y -= 12;
  if (inv.duration_minutes !== null) text(page, `Duration: ${formatDuration(inv.duration_minutes)}  |  Rate: ${inv.rate_label ?? ""}`, 320, y, font, 9, grey);
  y -= 24;

  page.drawRectangle({ x: L, y: y - 4, width: R - L, height: 18, color: rgb(0.93, 0.97, 0.95) });
  text(page, "Item", L + 6, y, bold, 9);
  right("Qty", 380, y, bold, 9);
  right("Rate", 460, y, bold, 9);
  right("Amount", R - 6, y, bold, 9);
  y -= 20;
  for (const it of items) {
    if (y < 140) break;
    text(page, it.description.slice(0, 70), L + 6, y, font, 9);
    right(String(it.quantity), 380, y, font, 9);
    right(it.item_type === "product" ? money(it.unit_price) : "", 460, y, font, 9);
    right(money(it.amount), R - 6, y, font, 9);
    y -= 15;
  }
  y -= 6;
  page.drawLine({ start: { x: 320, y }, end: { x: R, y }, thickness: 0.5, color: grey });
  y -= 16;
  const rows: [string, number, boolean?][] = [
    ["Gaming charges", inv.gaming_charge],
    ["Food & beverages", inv.fnb_charge],
    ["Subtotal", inv.subtotal],
  ];
  if (inv.discount_amount > 0) rows.push(["Discount", -inv.discount_amount]);
  if (inv.tax_amount > 0) rows.push([`${inv.tax_name ?? "Tax"} (${inv.tax_rate}%)`, inv.tax_amount]);
  if (inv.rounding_adjustment !== 0) rows.push(["Rounding", inv.rounding_adjustment]);
  rows.push(["Total", inv.total, true], ["Paid", inv.amount_paid], ["Credit (udhaar)", inv.amount_credited], ["Balance due", inv.balance_due, true]);
  for (const [k, v, b] of rows) {
    text(page, k, 330, y, b ? bold : font, 10);
    right(money(v), R - 6, y, b ? bold : font, 10);
    y -= 15;
  }

  const live = payments.filter((p) => p.amount !== 0);
  if (live.length) {
    y -= 10;
    text(page, "Payments", L, y, bold, 10);
    y -= 14;
    for (const p of live) {
      if (y < 60) break;
      text(page, `${formatLocal(p.created_at, tz)}  ${p.method.toUpperCase()}${p.kind === "reversal" ? " (reversal)" : ""}${p.reference ? `  Ref ${p.reference}` : ""}`, L, y, font, 9, grey);
      right(money(p.amount), R - 6, y, font, 9);
      y -= 13;
    }
  }
  text(page, settings.receipt_footer, L, 40, font, 9, grey);
  return pdf.save();
}
