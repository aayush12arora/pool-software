import { describe, expect, it } from "vitest";
import { buildUpiUri, isValidUpiId, parseUpiUri } from "@/lib/payments/upi";

describe("UPI payment URI", () => {
  it("builds an NPCI upi://pay link with the exact amount", () => {
    const uri = buildUpiUri({ vpa: "club@okhdfcbank", payeeName: "Cue & Paddle Club", amount: 649, transactionNote: "Invoice INV-000012", transactionRef: "INV-000012" });
    expect(uri.startsWith("upi://pay?pa=club%40okhdfcbank&")).toBe(true);
    const p = parseUpiUri(uri);
    expect(p).toMatchObject({ pa: "club@okhdfcbank", pn: "Cue & Paddle Club", am: "649.00", cu: "INR", tn: "Invoice INV-000012", tr: "INV-000012" });
  });
  it("always formats the amount with two decimals", () => {
    expect(parseUpiUri(buildUpiUri({ vpa: "a@ybl", payeeName: "X", amount: 0.5 })).am).toBe("0.50");
    expect(parseUpiUri(buildUpiUri({ vpa: "a@ybl", payeeName: "X", amount: "1234.567" })).am).toBe("1234.57");
  });
  it("percent-encodes reserved characters so parameters cannot be injected", () => {
    const uri = buildUpiUri({ vpa: "a@ybl", payeeName: "Evil&am=1", amount: 100, transactionNote: "note?x=y" });
    expect(uri).not.toContain("&am=1&");
    const p = parseUpiUri(uri);
    expect(p.am).toBe("100.00");
    expect(p.pn).toBe("Evil&am1"); // '=' stripped, '&' encoded
  });
  it("rejects invalid VPAs and non-positive amounts", () => {
    expect(isValidUpiId("club@okhdfcbank")).toBe(true);
    expect(isValidUpiId("not a vpa")).toBe(false);
    expect(isValidUpiId("a@1bank")).toBe(false);
    expect(() => buildUpiUri({ vpa: "bad", payeeName: "X", amount: 10 })).toThrow();
    expect(() => buildUpiUri({ vpa: "a@ybl", payeeName: "X", amount: 0 })).toThrow();
  });
});
