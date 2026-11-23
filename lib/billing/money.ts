/**
 * Money helpers. All arithmetic is done in integer paise to avoid floating
 * point drift; values are converted to rupees (2 decimals) at the edges.
 */
export type Paise = number;

export function toPaise(rupees: number | string | null | undefined): Paise {
  if (rupees === null || rupees === undefined || rupees === "") return 0;
  const n = typeof rupees === "string" ? Number(rupees) : rupees;
  if (!Number.isFinite(n)) throw new Error(`Invalid monetary value: ${rupees}`);
  return Math.round(n * 100);
}

export function fromPaise(paise: Paise): number {
  return Math.round(paise) / 100;
}

/** Fixed 2-decimal string suitable for numeric DB columns and UPI `am`. */
export function paiseToDecimalString(paise: Paise): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(Math.round(paise));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });

export function formatCurrency(rupees: number | string | null | undefined, currency = "INR"): string {
  const n = Number(rupees ?? 0);
  if (currency === "INR") return inr.format(n);
  return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(n);
}

/** Round half away from zero on integer division results. */
export function roundDiv(numerator: number, denominator: number): number {
  const q = numerator / denominator;
  return q < 0 ? -Math.round(-q) : Math.round(q);
}
