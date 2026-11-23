/**
 * Universal billing engine — one engine for every game category.
 * Pure & deterministic: the server feeds it database timestamps and the
 * pricing snapshot of the session; the frontend may use the same function
 * for a live *estimate* only.
 */
import { formatCurrency, fromPaise, roundDiv, toPaise } from "./money";
import type {
  DiscountInput,
  GamingChargeResult,
  InvoiceLineInput,
  InvoiceTotals,
  PricingConfig,
  RoundingPolicy,
  TaxConfig,
} from "./types";

const MS_PER_MINUTE = 60_000;

export function elapsedMinutes(startedAt: string | Date, endedAt: string | Date): number {
  const start = new Date(startedAt).getTime();
  const end = new Date(endedAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error("Invalid session timestamps");
  return Math.max(0, (end - start) / MS_PER_MINUTE);
}

/**
 * Round a duration to a billing increment.
 *  - `up`:      any started increment is charged (beyond the grace period)
 *  - `down`:    only completed increments are charged
 *  - `nearest`: half an increment or more rounds up
 */
export function roundToIncrement(minutes: number, increment: number, policy: RoundingPolicy, graceMinutes = 0): number {
  const inc = Math.max(1, Math.floor(increment));
  if (minutes <= 0) return 0;
  const whole = Math.floor(minutes / inc);
  const remainder = minutes - whole * inc;
  // Floating point guard: treat sub-millisecond remainders as zero
  if (remainder < 1e-6) return whole * inc;
  switch (policy) {
    case "down":
      return whole * inc;
    case "nearest":
      return (remainder >= inc / 2 ? whole + 1 : whole) * inc;
    case "up":
    default:
      return (remainder > graceMinutes ? whole + 1 : whole) * inc;
  }
}

/** Billed minutes for time-based models: minimum duration, increments, rounding. */
export function billableMinutes(actualMinutes: number, cfg: Pick<PricingConfig, "minimum_duration" | "billing_increment" | "rounding_policy" | "rate_configuration">): number {
  const grace = Math.max(0, Number(cfg.rate_configuration?.grace_minutes ?? 0));
  const rounded = roundToIncrement(actualMinutes, cfg.billing_increment || 1, cfg.rounding_policy, grace);
  return Math.max(rounded, Math.max(0, cfg.minimum_duration || 0));
}

function fmtMinutes(m: number): string {
  const h = Math.floor(m / 60);
  const min = Math.round(m % 60);
  if (h && min) return `${h}h ${min}m`;
  if (h) return `${h}h`;
  return `${min}m`;
}

export function describeRate(cfg: PricingConfig): string {
  const rc = cfg.rate_configuration ?? {};
  switch (cfg.pricing_model) {
    case "hourly":
      return `${formatCurrency(cfg.hourly_rate)}/hour`;
    case "per_minute":
      return `${formatCurrency(rc.per_minute_rate ?? cfg.hourly_rate / 60)}/minute`;
    case "fixed_package":
      return `${formatCurrency(cfg.per_session_rate)} per ${rc.package_minutes ?? cfg.billing_increment} min`;
    case "per_round":
      return `${formatCurrency(cfg.per_session_rate)} per game`;
    case "custom":
      return `${formatCurrency(rc.base_price ?? 0)} for first ${rc.base_minutes ?? 0} min, then ${formatCurrency(rc.overtime_hourly_rate ?? cfg.hourly_rate)}/hour`;
  }
}

/**
 * Compute the gaming charge for a session.
 * @param rounds only used by the per_round model
 */
export function calculateGamingCharge(
  cfg: PricingConfig,
  startedAt: string | Date,
  endedAt: string | Date,
  rounds = 0,
): GamingChargeResult {
  const actual = elapsedMinutes(startedAt, endedAt);
  const actualMinutes = Math.round(actual * 100) / 100;
  const rc = cfg.rate_configuration ?? {};
  const rateLabel = describeRate(cfg);
  const name = cfg.equipment_name ?? "Game";

  switch (cfg.pricing_model) {
    case "hourly": {
      const billed = billableMinutes(actual, cfg);
      const hourly = toPaise(cfg.hourly_rate);
      const charge = roundDiv(hourly * billed, 60);
      return {
        actualMinutes, billedMinutes: billed, chargePaise: charge,
        quantity: Math.round((billed / 60) * 100) / 100, unitPricePaise: hourly,
        description: `${name} — ${fmtMinutes(billed)} @ ${rateLabel}`, rateLabel,
      };
    }
    case "per_minute": {
      const billed = billableMinutes(actual, cfg);
      const perMinute = toPaise(rc.per_minute_rate ?? cfg.hourly_rate / 60);
      const charge = perMinute * billed;
      return {
        actualMinutes, billedMinutes: billed, chargePaise: charge, quantity: billed, unitPricePaise: perMinute,
        description: `${name} — ${billed} min @ ${rateLabel}`, rateLabel,
      };
    }
    case "fixed_package": {
      const pkgMinutes = Math.max(1, Math.floor(rc.package_minutes ?? cfg.billing_increment ?? 60));
      const grace = Math.max(0, Number(rc.grace_minutes ?? 0));
      const rounded = roundToIncrement(actual, pkgMinutes, cfg.rounding_policy, grace);
      const billed = Math.max(rounded, cfg.minimum_duration || 0, pkgMinutes); // at least one package
      const packages = Math.ceil(billed / pkgMinutes);
      const price = toPaise(cfg.per_session_rate);
      return {
        actualMinutes, billedMinutes: packages * pkgMinutes, chargePaise: packages * price,
        quantity: packages, unitPricePaise: price,
        description: `${name} — ${packages} × ${pkgMinutes} min slot`, rateLabel,
      };
    }
    case "per_round": {
      const n = Math.max(1, Math.floor(rounds || 0));
      const price = toPaise(cfg.per_session_rate);
      return {
        actualMinutes, billedMinutes: Math.round(actual), chargePaise: n * price, quantity: n, unitPricePaise: price,
        description: `${name} — ${n} game${n === 1 ? "" : "s"}`, rateLabel,
      };
    }
    case "custom": {
      const baseMinutes = Math.max(0, rc.base_minutes ?? 0);
      const basePrice = toPaise(rc.base_price ?? 0);
      const overtimeRate = toPaise(rc.overtime_hourly_rate ?? cfg.hourly_rate);
      const totalBilled = billableMinutes(actual, cfg);
      const billed = Math.max(totalBilled, baseMinutes);
      const overtime = Math.max(0, billed - baseMinutes);
      const charge = basePrice + roundDiv(overtimeRate * overtime, 60);
      return {
        actualMinutes, billedMinutes: billed, chargePaise: charge, quantity: 1, unitPricePaise: charge,
        description: `${name} — ${fmtMinutes(billed)} (${rateLabel})`, rateLabel,
      };
    }
    default:
      throw new Error(`Unsupported pricing model: ${(cfg as PricingConfig).pricing_model}`);
  }
}

export function calculateDiscount(subtotalPaise: number, discount: DiscountInput): number {
  if (!discount || discount.type === "none") return 0;
  if (discount.type === "percent") {
    const pct = Math.min(100, Math.max(0, discount.value));
    return Math.min(subtotalPaise, roundDiv(subtotalPaise * Math.round(pct * 100), 10_000));
  }
  return Math.min(subtotalPaise, Math.max(0, toPaise(discount.value)));
}

/** Consolidated invoice totals: subtotal → discount → tax → rounding → total. */
export function calculateInvoiceTotals(params: {
  gamingPaise: number;
  lines: InvoiceLineInput[];
  discount: DiscountInput;
  tax: TaxConfig;
  totalRounding: "none" | "nearest_rupee";
}): InvoiceTotals {
  const fnbPaise = params.lines.filter((l) => l.item_type === "product").reduce((s, l) => s + l.amountPaise, 0);
  const gamingPaise = params.gamingPaise;
  const subtotalPaise = gamingPaise + fnbPaise;
  const discountPaise = calculateDiscount(subtotalPaise, params.discount);
  const taxablePaise = subtotalPaise - discountPaise;
  const taxPaise = params.tax.enabled && params.tax.ratePercent > 0
    ? roundDiv(taxablePaise * Math.round(params.tax.ratePercent * 100), 10_000)
    : 0;
  const preRound = taxablePaise + taxPaise;
  const totalPaise = params.totalRounding === "nearest_rupee" ? Math.round(preRound / 100) * 100 : preRound;
  return {
    gamingPaise, fnbPaise, subtotalPaise, discountPaise, taxablePaise, taxPaise,
    roundingPaise: totalPaise - preRound, totalPaise,
  };
}

/** Live estimate for an active session (display only — never the billing truth). */
export function estimateSession(cfg: PricingConfig, startedAt: string, now: Date | string, rounds = 0) {
  const r = calculateGamingCharge(cfg, startedAt, now, rounds);
  return { ...r, charge: fromPaise(r.chargePaise) };
}
