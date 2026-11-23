/**
 * Role-based permission matrix. Enforced server-side in every route handler
 * (lib/api/handler.ts); the UI uses the same matrix only to hide controls.
 */
export type Role = "owner" | "manager" | "staff";

const ALL: Role[] = ["owner", "manager", "staff"];
const MGMT: Role[] = ["owner", "manager"];
const OWNER: Role[] = ["owner"];

export const PERMISSIONS = {
  "dashboard.view": ALL,
  "equipment.view": ALL,
  "equipment.manage": OWNER, // create/edit equipment, rates, categories
  "equipment.status": MGMT, // maintenance / reserved / disable
  "sessions.start": ALL,
  "sessions.end": ALL,
  "sessions.cancel": MGMT,
  "sessions.view": ALL,
  "customers.view": ALL,
  "customers.create": ALL,
  "customers.edit": MGMT,
  "customers.contact": ALL, // view mobile numbers
  "orders.manage": ALL,
  "invoices.view": ALL,
  "invoices.create": ALL,
  "invoices.discount": ALL, // staff limited by staff_max_discount_percent
  "invoices.discount_unlimited": MGMT,
  "invoices.cancel": MGMT,
  "payments.record": ALL, // cash / card / credit
  "payments.verify_upi": MGMT, // staff additionally allowed when settings.staff_can_verify_upi
  "payments.reverse": MGMT,
  "ledger.view": ALL,
  "ledger.repayment": ALL,
  "ledger.adjust": MGMT,
  "products.view": ALL,
  "products.manage": OWNER,
  "inventory.adjust": MGMT,
  "reports.view": MGMT,
  "reports.financial": OWNER, // profit / cost data
  "reservations.manage": ALL,
  "settings.view": ALL,
  "settings.manage": OWNER,
  "staff.manage": OWNER,
  "audit.view": OWNER,
} as const satisfies Record<string, Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export function canVerifyUpi(role: Role | null | undefined, staffCanVerifyUpi: boolean): boolean {
  if (can(role, "payments.verify_upi")) return true;
  return role === "staff" && staffCanVerifyUpi;
}

export function maxDiscountPercent(role: Role, staffLimit: number): number {
  return can(role, "invoices.discount_unlimited") ? 100 : staffLimit;
}
