/**
 * Builds the invoice payload persisted by create_session_invoice /
 * create_order_invoice. Pure function — fully unit tested.
 */
import { calculateGamingCharge, calculateInvoiceTotals } from "./engine";
import { fromPaise, toPaise } from "./money";
import type { DiscountInput, InvoiceLineInput, PricingConfig } from "./types";

export interface BillingSettings {
  tax_enabled: boolean;
  tax_name: string;
  tax_rate: number;
  total_rounding: "none" | "nearest_rupee";
}

export interface OrderLine {
  product_id: string;
  product_name: string;
  unit_price: number;
  quantity: number;
}

export interface InvoicePayload {
  invoice: Record<string, unknown>;
  items: Record<string, unknown>[];
}

function productLines(lines: OrderLine[]): InvoiceLineInput[] {
  return lines.map((l) => {
    const unit = toPaise(l.unit_price);
    return {
      item_type: "product",
      description: l.product_name,
      quantity: l.quantity,
      unitPricePaise: unit,
      amountPaise: unit * l.quantity,
      product_id: l.product_id,
    };
  });
}

function serialize(lines: InvoiceLineInput[]) {
  return lines.map((l) => ({
    item_type: l.item_type,
    description: l.description,
    quantity: l.quantity,
    unit_price: fromPaise(l.unitPricePaise),
    amount: fromPaise(l.amountPaise),
    product_id: l.product_id ?? null,
  }));
}

export function buildSessionInvoice(params: {
  pricing: PricingConfig;
  startedAt: string;
  endedAt: string;
  rounds: number;
  orderLines: OrderLine[];
  discount: DiscountInput;
  settings: BillingSettings;
  notes?: string | null;
}): InvoicePayload & { totals: ReturnType<typeof calculateInvoiceTotals>; gaming: ReturnType<typeof calculateGamingCharge> } {
  const gaming = calculateGamingCharge(params.pricing, params.startedAt, params.endedAt, params.rounds);
  const gamingLine: InvoiceLineInput = {
    item_type: "gaming",
    description: gaming.description,
    quantity: gaming.quantity > 0 ? gaming.quantity : 1,
    unitPricePaise: gaming.unitPricePaise,
    amountPaise: gaming.chargePaise,
  };
  const products = productLines(params.orderLines);
  const totals = calculateInvoiceTotals({
    gamingPaise: gaming.chargePaise,
    lines: products,
    discount: params.discount,
    tax: { enabled: params.settings.tax_enabled, name: params.settings.tax_name, ratePercent: params.settings.tax_rate },
    totalRounding: params.settings.total_rounding,
  });
  return {
    gaming,
    totals,
    invoice: {
      equipment_name: params.pricing.equipment_name ?? null,
      category_name: params.pricing.category_name ?? null,
      pricing_model: params.pricing.pricing_model,
      rate_label: gaming.rateLabel,
      hourly_rate: params.pricing.hourly_rate,
      session_start: params.startedAt,
      session_end: params.endedAt,
      duration_minutes: gaming.actualMinutes,
      billed_minutes: gaming.billedMinutes,
      ...totalsToColumns(totals, params.discount, params.settings),
      notes: params.notes ?? null,
    },
    items: serialize([gamingLine, ...products]),
  };
}

export function buildOrderInvoice(params: {
  orderLines: OrderLine[];
  discount: DiscountInput;
  settings: BillingSettings;
  notes?: string | null;
}): InvoicePayload & { totals: ReturnType<typeof calculateInvoiceTotals> } {
  const products = productLines(params.orderLines);
  const totals = calculateInvoiceTotals({
    gamingPaise: 0,
    lines: products,
    discount: params.discount,
    tax: { enabled: params.settings.tax_enabled, name: params.settings.tax_name, ratePercent: params.settings.tax_rate },
    totalRounding: params.settings.total_rounding,
  });
  return {
    totals,
    invoice: { ...totalsToColumns(totals, params.discount, params.settings), notes: params.notes ?? null },
    items: serialize(products),
  };
}

function totalsToColumns(t: ReturnType<typeof calculateInvoiceTotals>, discount: DiscountInput, s: BillingSettings) {
  return {
    gaming_charge: fromPaise(t.gamingPaise),
    fnb_charge: fromPaise(t.fnbPaise),
    subtotal: fromPaise(t.subtotalPaise),
    discount_type: discount.type,
    discount_value: discount.type === "none" ? 0 : discount.value,
    discount_amount: fromPaise(t.discountPaise),
    tax_name: s.tax_enabled ? s.tax_name : null,
    tax_rate: s.tax_enabled ? s.tax_rate : 0,
    tax_amount: fromPaise(t.taxPaise),
    rounding_adjustment: fromPaise(t.roundingPaise),
    total: fromPaise(t.totalPaise),
  };
}

/** Discount as a percentage of subtotal — used to enforce staff limits. */
export function discountPercentOf(subtotalPaise: number, discountPaise: number): number {
  if (subtotalPaise <= 0) return 0;
  return (discountPaise / subtotalPaise) * 100;
}
