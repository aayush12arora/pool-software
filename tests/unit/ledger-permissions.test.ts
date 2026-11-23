import { describe, expect, it } from "vitest";
import { ledgerBalance, runningBalances } from "@/lib/ledger/balance";
import { can, canVerifyUpi, maxDiscountPercent } from "@/lib/auth/permissions";

describe("customer ledger balances", () => {
  const entries = [
    { debit: 500, credit: 0 }, // credit sale
    { debit: 0, credit: 200 }, // partial repayment
    { debit: 150.5, credit: 0 },
    { debit: 0, credit: 450.5 }, // full repayment
  ];
  it("derives running balances from transactions", () => {
    expect(runningBalances(entries).map((e) => e.running_balance)).toEqual([500, 300, 450.5, 0]);
  });
  it("final balance equals Σdebit − Σcredit", () => {
    expect(ledgerBalance(entries)).toBe(0);
    expect(ledgerBalance(entries.slice(0, 3))).toBe(450.5);
  });
});

describe("staff permissions", () => {
  it("staff can run the floor but not change rates, settings or reverse payments", () => {
    for (const p of ["sessions.start", "sessions.end", "orders.manage", "payments.record", "invoices.create", "ledger.repayment"] as const) expect(can("staff", p)).toBe(true);
    for (const p of ["equipment.manage", "settings.manage", "payments.reverse", "invoices.cancel", "reports.view", "staff.manage", "ledger.adjust", "products.manage"] as const) expect(can("staff", p)).toBe(false);
  });
  it("managers get operations + reports but not owner settings", () => {
    expect(can("manager", "reports.view")).toBe(true);
    expect(can("manager", "payments.reverse")).toBe(true);
    expect(can("manager", "settings.manage")).toBe(false);
    expect(can("manager", "staff.manage")).toBe(false);
    expect(can("manager", "equipment.manage")).toBe(false);
  });
  it("owner has full access", () => {
    expect(can("owner", "settings.manage")).toBe(true);
    expect(can("owner", "staff.manage")).toBe(true);
    expect(can("owner", "audit.view")).toBe(true);
  });
  it("unknown / missing roles have no access", () => {
    expect(can(null, "dashboard.view")).toBe(false);
  });
  it("UPI confirmation for staff depends on club setting", () => {
    expect(canVerifyUpi("staff", false)).toBe(false);
    expect(canVerifyUpi("staff", true)).toBe(true);
    expect(canVerifyUpi("manager", false)).toBe(true);
  });
  it("discount limits", () => {
    expect(maxDiscountPercent("staff", 10)).toBe(10);
    expect(maxDiscountPercent("manager", 10)).toBe(100);
  });
});
