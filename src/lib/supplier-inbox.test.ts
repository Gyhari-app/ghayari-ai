import { describe, expect, it } from "vitest";
import { contactResult, replyInsertErrorMessage } from "./supplier-inbox";

describe("replyInsertErrorMessage", () => {
  it("maps unique violation to the duplicate-reply message", () => {
    expect(replyInsertErrorMessage("23505")).toBe("سبق أن أرسلت عرضاً لهذا الطلب");
  });
  it("falls back to a generic message", () => {
    expect(replyInsertErrorMessage(undefined)).toContain("تعذر إرسال العرض");
  });
});

describe("contactResult", () => {
  it("returns the phone when present", () => {
    expect(contactResult(" +971500000000 ", false)).toEqual({ ok: true, phone: "+971500000000" });
  });
  it("reports null as unavailable", () => {
    expect(contactResult(null, false).ok).toBe(false);
  });
  it("reports errors", () => {
    expect(contactResult("+971", true).ok).toBe(false);
  });
});
