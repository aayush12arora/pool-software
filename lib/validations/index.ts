import { z } from "zod";

export const uuid = z.string().uuid("Invalid id");
const trimmed = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().max(max).nullable().optional());

export const mobileSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .refine((v) => /^\+?[0-9]{6,15}$/.test(v), "Enter a valid mobile number");
const optionalMobile = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), mobileSchema.nullable().optional());
const money = z.coerce.number().min(0, "Must be zero or more").max(10_000_000).multipleOf(0.01, "At most 2 decimals");
const positiveMoney = z.coerce.number().positive("Must be greater than zero").max(10_000_000).multipleOf(0.01, "At most 2 decimals");

// ---- Auth -----------------------------------------------------------------
// Login IDs look like emails but may omit a domain suffix (e.g. "name@club").
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).regex(/^[^\s@]+@[^\s@]+$/, "Enter your login ID (e.g. name@club)"),
  password: z.string().min(1).max(200),
});
export const forgotPasswordSchema = z.object({ email: z.string().trim().email() });
export const resetPasswordSchema = z.object({ password: z.string().min(8, "Use at least 8 characters").max(200) });

// ---- Customers ------------------------------------------------------------
export const customerCreateSchema = z.object({
  full_name: trimmed(120).min(1, "Name is required"),
  mobile: optionalMobile,
  notes: optionalText(1000),
});
export const customerUpdateSchema = customerCreateSchema.partial();
export const customerSearchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  with_dues: z.enum(["true", "false"]).optional(),
});

// ---- Equipment & categories ------------------------------------------------
export const pricingModels = ["hourly", "per_minute", "fixed_package", "per_round", "custom"] as const;
export const equipmentStatuses = ["available", "occupied", "payment_pending", "reserved", "maintenance", "disabled"] as const;

export const rateConfigurationSchema = z
  .object({
    per_minute_rate: money.optional(),
    package_minutes: z.coerce.number().int().min(1).max(1440).optional(),
    base_minutes: z.coerce.number().int().min(0).max(1440).optional(),
    base_price: money.optional(),
    overtime_hourly_rate: money.optional(),
    grace_minutes: z.coerce.number().int().min(0).max(60).optional(),
  })
  .strict();

const equipmentBase = z.object({
  name: trimmed(80).min(1, "Name is required"),
  category_id: uuid,
  equipment_type: trimmed(40).min(1).default("table"),
  description: optionalText(500),
  pricing_model: z.enum(pricingModels),
  hourly_rate: money.default(0),
  per_session_rate: money.default(0),
  minimum_duration: z.coerce.number().int().min(0).max(1440).default(0),
  billing_increment: z.coerce.number().int().min(1).max(1440).default(1),
  rounding_policy: z.enum(["up", "down", "nearest"]).default("up"),
  rate_configuration: rateConfigurationSchema.default({}),
  sort_order: z.coerce.number().int().min(0).max(10_000).default(0),
});

function pricingRefinement(v: Partial<z.infer<typeof equipmentBase>>, ctx: z.RefinementCtx) {
  if (!v.pricing_model) return;
  const rc = v.rate_configuration ?? {};
  if ((v.pricing_model === "hourly") && !(Number(v.hourly_rate) > 0))
    ctx.addIssue({ code: "custom", path: ["hourly_rate"], message: "Hourly rate is required" });
  if (v.pricing_model === "per_minute" && !(Number(rc.per_minute_rate) > 0) && !(Number(v.hourly_rate) > 0))
    ctx.addIssue({ code: "custom", path: ["rate_configuration", "per_minute_rate"], message: "Per-minute rate is required" });
  if ((v.pricing_model === "fixed_package" || v.pricing_model === "per_round") && !(Number(v.per_session_rate) > 0))
    ctx.addIssue({ code: "custom", path: ["per_session_rate"], message: "Package / game price is required" });
  if (v.pricing_model === "fixed_package" && !rc.package_minutes)
    ctx.addIssue({ code: "custom", path: ["rate_configuration", "package_minutes"], message: "Package length (minutes) is required" });
  if (v.pricing_model === "custom" && (rc.base_minutes === undefined || rc.base_price === undefined))
    ctx.addIssue({ code: "custom", path: ["rate_configuration", "base_price"], message: "Base minutes and base price are required" });
}

export const equipmentCreateSchema = equipmentBase.superRefine(pricingRefinement);
export const equipmentUpdateSchema = equipmentBase.partial().superRefine(pricingRefinement);
export const equipmentStatusSchema = z.object({
  status: z.enum(["available", "reserved", "maintenance", "disabled"]),
  note: optionalText(300),
});

export const gameCategorySchema = z.object({
  name: trimmed(60).min(1),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers and dashes").max(60),
  description: optionalText(300),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#10b981"),
  sort_order: z.coerce.number().int().min(0).default(0),
  is_active: z.boolean().default(true),
});

// ---- Sessions -------------------------------------------------------------
export const startSessionSchema = z
  .object({
    equipment_id: uuid,
    customer_id: uuid.nullable().optional(),
    customer_name: optionalText(120),
    customer_mobile: optionalMobile,
    create_customer: z.boolean().default(false),
    notes: optionalText(500),
    reservation_id: uuid.nullable().optional(),
  })
  .refine((v) => !v.create_customer || !!v.customer_name, { message: "Name is required to register a customer", path: ["customer_name"] });

export const discountSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("none") }),
  z.object({ type: z.literal("percent"), value: z.coerce.number().min(0).max(100) }),
  z.object({ type: z.literal("amount"), value: money }),
]);

export const endSessionSchema = z.object({
  rounds: z.coerce.number().int().min(0).max(1000).optional(),
  discount: discountSchema.default({ type: "none" }),
  notes: optionalText(500),
});
export const sessionRoundsSchema = z.object({ rounds: z.coerce.number().int().min(0).max(1000) });
export const cancelSchema = z.object({ reason: trimmed(300).min(3, "Please give a reason") });
export const sessionListSchema = z.object({
  status: z.enum(["active", "ended", "billed", "closed", "cancelled"]).optional(),
  equipment_id: uuid.optional(),
  customer_id: uuid.optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

// ---- Products & orders ----------------------------------------------------
export const productSchema = z.object({
  name: trimmed(120).min(1),
  category_id: uuid,
  price: money,
  cost_price: z.preprocess((v) => (v === "" || v === undefined ? null : v), money.nullable()),
  sku: optionalText(40),
  track_inventory: z.boolean().default(true),
  low_stock_threshold: z.coerce.number().int().min(0).max(100000).default(5),
  is_active: z.boolean().default(true),
  initial_stock: z.coerce.number().int().min(0).max(1_000_000).optional(),
});
export const productUpdateSchema = productSchema.omit({ initial_stock: true }).partial();
export const productCategorySchema = z.object({ name: trimmed(60).min(1), sort_order: z.coerce.number().int().min(0).default(0) });
export const stockAdjustSchema = z.object({
  change: z.coerce.number().int().refine((v) => v !== 0, "Change cannot be zero").refine((v) => Math.abs(v) <= 100000, "Too large"),
  reason: z.enum(["restock", "adjustment"]),
  note: optionalText(300),
});

export const addItemSchema = z
  .object({
    session_id: uuid.optional(),
    order_id: uuid.optional(),
    product_id: uuid,
    quantity: z.coerce.number().int().min(1).max(500),
  })
  .refine((v) => !!v.session_id !== !!v.order_id, "Provide either a session or an order");
export const itemQuantitySchema = z.object({ quantity: z.coerce.number().int().min(0).max(500) });
export const createOrderSchema = z.object({ customer_id: uuid.nullable().optional(), customer_name: optionalText(120) });
export const checkoutSchema = z.object({ discount: discountSchema.default({ type: "none" }), notes: optionalText(500) });

// ---- Payments & ledger ----------------------------------------------------
export const paymentMethods = ["cash", "upi", "card", "credit"] as const;
export const recordPaymentSchema = z.object({
  invoice_id: uuid,
  splits: z
    .array(
      z.object({
        method: z.enum(paymentMethods),
        amount: positiveMoney,
        reference: optionalText(100),
      }),
    )
    .min(1)
    .max(6),
  idempotency_key: z.string().min(8).max(100),
  notes: optionalText(300),
});
export const verifyUpiSchema = z.object({
  invoice_id: uuid,
  amount: positiveMoney,
  reference: trimmed(64).min(4, "Enter the UPI transaction reference (UTR)"),
  idempotency_key: z.string().min(8).max(100),
  notes: optionalText(300),
});
export const reversePaymentSchema = z.object({ reason: trimmed(300).min(3, "Please give a reason") });
export const repaymentSchema = z.object({
  customer_id: uuid,
  amount: positiveMoney,
  method: z.enum(["cash", "upi", "card"]),
  reference: optionalText(100),
  idempotency_key: z.string().min(8).max(100),
  notes: optionalText(300),
});
export const ledgerAdjustmentSchema = z.object({
  customer_id: uuid,
  type: z.enum(["adjustment_debit", "adjustment_credit"]),
  amount: positiveMoney,
  description: trimmed(300).min(3),
});

export const listQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.string().max(30).optional(),
  method: z.enum(paymentMethods).optional(),
  customer_id: uuid.optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

// ---- Reports --------------------------------------------------------------
export const reportQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  group_by: z.enum(["day", "week", "month"]).default("day"),
}).refine((v) => v.from <= v.to, "'from' must be before 'to'");

// ---- Settings & staff -----------------------------------------------------
export const settingsSchema = z
  .object({
    club_name: trimmed(120).min(1),
    logo_url: z.preprocess((v) => (v === "" ? null : v), z.string().url().max(500).nullable()),
    address: optionalText(300),
    phone: optionalText(40),
    email: z.preprocess((v) => (v === "" ? null : v), z.string().email().nullable()),
    gstin: z.preprocess((v) => (v === "" ? null : v), z.string().trim().toUpperCase().regex(/^[0-9A-Z]{15}$/, "GSTIN must be 15 characters").nullable()),
    currency: z.enum(["INR"]),
    timezone: z.string().min(3).max(60).refine((tz) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } }, "Unknown timezone"),
    upi_enabled: z.boolean(),
    upi_id: z.preprocess((v) => (v === "" ? null : v), z.string().trim().regex(/^[a-zA-Z0-9.\-_]{1,256}@[a-zA-Z][a-zA-Z0-9.\-]{1,64}$/, "Invalid UPI ID").nullable()),
    upi_merchant_name: optionalText(50),
    qr_mode: z.enum(["dynamic", "uploaded"]),
    enabled_payment_methods: z.array(z.enum(paymentMethods)).min(1),
    staff_can_verify_upi: z.boolean(),
    gateway_provider: z.enum(["none", "razorpay"]),
    gateway_key_id: optionalText(100),
    tax_enabled: z.boolean(),
    tax_name: trimmed(20).min(1),
    tax_rate: z.coerce.number().min(0).max(100),
    total_rounding: z.enum(["none", "nearest_rupee"]),
    staff_max_discount_percent: z.coerce.number().min(0).max(100),
    invoice_prefix: z.string().trim().regex(/^[A-Za-z0-9\-/]{0,12}$/, "Letters, numbers, - and / only (max 12)"),
    release_equipment_on: z.enum(["payment", "invoice"]),
    allow_negative_stock: z.boolean(),
    receipt_header: optionalText(200),
    receipt_footer: trimmed(300),
    receipt_paper: z.enum(["58mm", "80mm"]),
    operating_hours_per_day: z.coerce.number().min(1).max(24),
  })
  .partial();

export const staffCreateSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  full_name: trimmed(120).min(1),
  phone: optionalText(20),
  role: z.enum(["manager", "staff", "owner"]),
  password: z.string().min(8, "Use at least 8 characters").max(200),
});
export const staffUpdateSchema = z.object({
  full_name: trimmed(120).min(1).optional(),
  phone: optionalText(20),
  role: z.enum(["manager", "staff", "owner"]).optional(),
  is_active: z.boolean().optional(),
});

// ---- Reservations ---------------------------------------------------------
export const reservationSchema = z
  .object({
    equipment_id: uuid,
    customer_id: uuid.nullable().optional(),
    customer_name: optionalText(120),
    customer_mobile: optionalMobile,
    starts_at: z.string().datetime({ offset: true }),
    ends_at: z.string().datetime({ offset: true }),
    notes: optionalText(300),
  })
  .refine((v) => new Date(v.ends_at) > new Date(v.starts_at), { message: "End must be after start", path: ["ends_at"] })
  .refine((v) => !!v.customer_id || !!v.customer_name, { message: "Customer name is required", path: ["customer_name"] });
export const reservationUpdateSchema = z.object({ status: z.enum(["cancelled", "no_show"]) });
