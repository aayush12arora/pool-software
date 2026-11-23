/** Application error with an HTTP status and a safe, user-facing message. */
export class AppError extends Error {
  constructor(message: string, public status = 400, public code = "BAD_REQUEST") {
    super(message);
    this.name = "AppError";
  }
}

export const unauthorized = () => new AppError("Please sign in to continue", 401, "UNAUTHORIZED");
export const forbidden = (msg = "You do not have permission to perform this action") => new AppError(msg, 403, "FORBIDDEN");
export const notFound = (what = "Resource") => new AppError(`${what} not found`, 404, "NOT_FOUND");

const STATUS_BY_CODE: Record<string, number> = {
  NOT_FOUND: 404,
  VALIDATION: 422,
  EQUIPMENT_NOT_AVAILABLE: 409,
  EQUIPMENT_INACTIVE: 409,
  EQUIPMENT_IN_USE: 409,
  SESSION_NOT_ACTIVE: 409,
  SESSION_NOT_ENDED: 409,
  SESSION_HAS_ITEMS: 409,
  ALREADY_INVOICED: 409,
  ALREADY_REVERSED: 409,
  INVOICE_MISMATCH: 409,
  INVOICE_SETTLED: 409,
  INVOICE_CANCELLED: 409,
  INVOICE_HAS_PAYMENTS: 409,
  AMOUNT_EXCEEDS_BALANCE: 422,
  METHOD_DISABLED: 422,
  CUSTOMER_REQUIRED: 422,
  INSUFFICIENT_STOCK: 409,
  PRODUCT_UNAVAILABLE: 409,
  ORDER_CLOSED: 409,
  IMMUTABLE_RECORD: 403,
  CONFIG_MISSING: 500,
};

interface PgLikeError {
  message?: string;
  code?: string;
  details?: string;
}

/**
 * Translate a Supabase/PostgREST error into an AppError. Business functions
 * raise 'CODE: message'; unique violations etc. get generic safe messages.
 */
export function fromDbError(err: PgLikeError | null | undefined, fallback = "Database operation failed"): AppError {
  if (!err) return new AppError(fallback, 500, "DB_ERROR");
  const msg = err.message ?? "";
  const m = /^([A-Z_]+): (.+)$/s.exec(msg);
  if (m && STATUS_BY_CODE[m[1]]) return new AppError(m[2], STATUS_BY_CODE[m[1]], m[1]);
  if (err.code === "23505") return new AppError("A record with these details already exists", 409, "DUPLICATE");
  if (err.code === "23503") return new AppError("Referenced record does not exist or is still in use", 409, "FK_VIOLATION");
  if (err.code === "23514") return new AppError("Value violates a business rule", 422, "CHECK_VIOLATION");
  if (err.code === "23P01") return new AppError("This time slot overlaps an existing booking", 409, "OVERLAP");
  if (err.code === "22P02") return new AppError("Invalid identifier", 400, "INVALID_INPUT");
  console.error("[db]", err);
  return new AppError(fallback, 500, "DB_ERROR");
}
