import { describe, expect, it } from "vitest";
import { authUserId, contactResult, replyInsertErrorMessage, withdrawErrorMessage } from "./supplier-inbox";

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

describe("authUserId", () => {
  it("returns the user id", () => {
    expect(authUserId("u1", null)).toBe("u1");
  });
  it("treats a missing session as signed out", () => {
    expect(authUserId(null, { name: "AuthSessionMissingError" })).toBeNull();
  });
  it("throws on any other auth error", () => {
    expect(() => authUserId(null, { name: "AuthRetryableFetchError" })).toThrow();
  });
});

describe("withdrawErrorMessage", () => {
  it("is silent when a row was updated", () => {
    expect(withdrawErrorMessage(1, false)).toBeNull();
  });
  it("explains a zero-row update", () => {
    expect(withdrawErrorMessage(0, false)).toContain("لم يتم سحب العرض");
  });
  it("reports errors", () => {
    expect(withdrawErrorMessage(0, true)).toContain("تعذر سحب العرض");
  });
});
