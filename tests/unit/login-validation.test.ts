import { describe, expect, it } from "vitest";
import { loginSchema } from "@/lib/validations";

describe("login ID validation", () => {
  it("accepts IDs without a domain suffix and normal emails", () => {
    expect(loginSchema.parse({ email: " Shivam@PlayArena ", password: "x" }).email).toBe("shivam@playarena");
    expect(loginSchema.safeParse({ email: "owner@club.com", password: "x" }).success).toBe(true);
  });
  it("rejects malformed IDs", () => {
    for (const email of ["shivam", "@playarena", "a b@club", "a@b@c"]) expect(loginSchema.safeParse({ email, password: "x" }).success).toBe(false);
  });
});
