import type { PricingConfig, PricingModel, RoundingPolicy, RateConfiguration } from "@/lib/billing/types";
import type { Role } from "@/lib/auth/permissions";

export type EquipmentStatus = "available" | "occupied" | "payment_pending" | "reserved" | "maintenance" | "disabled";
export type SessionStatus = "active" | "ended" | "billed" | "closed" | "cancelled";
export type InvoiceStatus = "draft" | "pending" | "partially_paid" | "paid" | "credit" | "cancelled";
export type PaymentMethod = "cash" | "upi" | "card" | "credit";
export type PaymentKind = "invoice_payment" | "repayment" | "reversal";
export type LedgerEntryType = "credit_sale" | "repayment" | "adjustment_debit" | "adjustment_credit" | "reversal";

export interface Profile {
  id: string;
  email: string | null;
  full_name: string;
  phone: string | null;
  role: Role;
  is_active: boolean;
  created_at: string;
}

export interface ClubSettings {
  club_name: string;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  currency: string;
  timezone: string;
  upi_enabled: boolean;
  upi_id: string | null;
  upi_merchant_name: string | null;
  payment_qr_url: string | null;
  qr_mode: "dynamic" | "uploaded";
  enabled_payment_methods: PaymentMethod[];
  staff_can_verify_upi: boolean;
  gateway_provider: "none" | "razorpay";
  gateway_key_id: string | null;
  tax_enabled: boolean;
  tax_name: string;
  tax_rate: number;
  total_rounding: "none" | "nearest_rupee";
  staff_max_discount_percent: number;
  invoice_prefix: string;
  invoice_counter: number;
  release_equipment_on: "payment" | "invoice";
  allow_negative_stock: boolean;
  receipt_header: string | null;
  receipt_footer: string;
  receipt_paper: "58mm" | "80mm";
  operating_hours_per_day: number;
  updated_at: string;
}

export interface GameCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string;
  sort_order: number;
  is_active: boolean;
}

export interface Equipment {
  id: string;
  name: string;
  category_id: string;
  equipment_type: string;
  description: string | null;
  pricing_model: PricingModel;
  hourly_rate: number;
  per_session_rate: number;
  minimum_duration: number;
  billing_increment: number;
  rounding_policy: RoundingPolicy;
  rate_configuration: RateConfiguration;
  status: EquipmentStatus;
  maintenance_note: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  category?: GameCategory;
}

export interface Customer {
  id: string;
  full_name: string;
  mobile: string | null;
  notes: string | null;
  created_at: string;
  balance?: number;
}

export interface GamingSession {
  id: string;
  equipment_id: string;
  customer_id: string | null;
  customer_name: string;
  customer_mobile: string | null;
  notes: string | null;
  status: SessionStatus;
  started_at: string;
  ended_at: string | null;
  rounds: number;
  pricing_snapshot: PricingConfig;
  duration_minutes: number | null;
  billed_minutes: number | null;
  gaming_charge: number | null;
  started_by: string | null;
  ended_by: string | null;
  created_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  product_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  created_at: string;
}

export interface Order {
  id: string;
  order_type: "session" | "standalone";
  session_id: string | null;
  customer_id: string | null;
  customer_name: string | null;
  status: "open" | "closed" | "billed" | "cancelled";
  invoice_id: string | null;
  created_at: string;
  items?: OrderItem[];
}

export interface Invoice {
  id: string;
  invoice_number: string;
  public_token: string;
  session_id: string | null;
  order_id: string | null;
  customer_id: string | null;
  customer_name: string;
  customer_mobile: string | null;
  equipment_id: string | null;
  equipment_name: string | null;
  category_name: string | null;
  pricing_model: PricingModel | null;
  rate_label: string | null;
  hourly_rate: number | null;
  session_start: string | null;
  session_end: string | null;
  duration_minutes: number | null;
  billed_minutes: number | null;
  gaming_charge: number;
  fnb_charge: number;
  subtotal: number;
  discount_type: "none" | "percent" | "amount";
  discount_value: number;
  discount_amount: number;
  tax_name: string | null;
  tax_rate: number;
  tax_amount: number;
  rounding_adjustment: number;
  total: number;
  amount_paid: number;
  amount_credited: number;
  balance_due: number;
  status: InvoiceStatus;
  notes: string | null;
  created_by: string | null;
  settled_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
}

export interface InvoiceItem {
  id: string;
  invoice_id: string;
  item_type: "gaming" | "product";
  description: string;
  quantity: number;
  unit_price: number;
  amount: number;
  product_id: string | null;
  sort_order: number;
}

export interface Payment {
  id: string;
  kind: PaymentKind;
  invoice_id: string | null;
  customer_id: string | null;
  method: PaymentMethod;
  amount: number;
  reference: string | null;
  verification_source: "manual" | "gateway" | "system";
  gateway: string | null;
  gateway_payment_id: string | null;
  reverses_payment_id: string | null;
  notes: string | null;
  received_by: string | null;
  created_at: string;
}

export interface LedgerEntry {
  id: string;
  customer_id: string;
  invoice_id: string | null;
  payment_id: string | null;
  entry_type: LedgerEntryType;
  debit: number;
  credit: number;
  balance_after: number;
  description: string;
  created_by: string | null;
  created_at: string;
}

export interface ProductCategory {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
}

export interface Product {
  id: string;
  name: string;
  category_id: string;
  price: number;
  cost_price: number | null;
  stock: number;
  track_inventory: boolean;
  low_stock_threshold: number;
  sku: string | null;
  image_url: string | null;
  is_active: boolean;
  category?: ProductCategory;
}

export interface Reservation {
  id: string;
  equipment_id: string;
  customer_id: string | null;
  customer_name: string;
  customer_mobile: string | null;
  starts_at: string;
  ends_at: string;
  status: "booked" | "checked_in" | "cancelled" | "no_show";
  notes: string | null;
  created_at: string;
}
