export type PricingModel = "hourly" | "per_minute" | "fixed_package" | "per_round" | "custom";
export type RoundingPolicy = "up" | "down" | "nearest";

/**
 * Per-model options stored in gaming_equipment.rate_configuration (JSONB).
 *  - per_minute:    { per_minute_rate }
 *  - fixed_package: { package_minutes }   price per package = per_session_rate
 *  - custom:        { base_minutes, base_price, overtime_hourly_rate }
 *  - any model:     { grace_minutes } — minutes forgiven before billing the next increment
 */
export interface RateConfiguration {
  per_minute_rate?: number;
  package_minutes?: number;
  base_minutes?: number;
  base_price?: number;
  overtime_hourly_rate?: number;
  grace_minutes?: number;
}

/** Snapshot of equipment pricing captured when the session started. */
export interface PricingConfig {
  pricing_model: PricingModel;
  hourly_rate: number;
  per_session_rate: number;
  minimum_duration: number; // minutes
  billing_increment: number; // minutes
  rounding_policy: RoundingPolicy;
  rate_configuration: RateConfiguration;
  equipment_name?: string;
  category_name?: string;
}

export interface GamingChargeResult {
  /** Exact elapsed minutes (2 decimal precision). */
  actualMinutes: number;
  /** Minutes after minimum + increments + rounding. */
  billedMinutes: number;
  /** Charge in paise. */
  chargePaise: number;
  /** Units for invoice line (packages, rounds, minutes...). */
  quantity: number;
  unitPricePaise: number;
  description: string;
  rateLabel: string;
}

export type DiscountInput =
  | { type: "none" }
  | { type: "percent"; value: number }
  | { type: "amount"; value: number };

export interface TaxConfig {
  enabled: boolean;
  name: string;
  ratePercent: number;
}

export interface InvoiceLineInput {
  item_type: "gaming" | "product";
  description: string;
  quantity: number;
  unitPricePaise: number;
  amountPaise: number;
  product_id?: string | null;
}

export interface InvoiceTotals {
  gamingPaise: number;
  fnbPaise: number;
  subtotalPaise: number;
  discountPaise: number;
  taxablePaise: number;
  taxPaise: number;
  roundingPaise: number;
  totalPaise: number;
}
