import { describe, expect, it } from "vitest";
import { friendlyAuthError, safeNextPath } from "@/lib/auth";

describe("safeNextPath", () => {
  it("keeps paths on this site", () => {
    expect(safeNextPath("/requests/1?a=b#c")).toBe("/requests/1?a=b#c");
  });
  it.each([null, undefined, "", "requests", "https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "javascript:alert(1)"])(
    "sends %j home", (value) => expect(safeNextPath(value)).toBe("/"),
  );
});

describe("friendlyAuthError", () => {
  it("explains closed sign-ups", () => {
    expect(friendlyAuthError({ message: "Signups not allowed for this instance", code: "signup_disabled" })).toContain("التسجيل مغلق");
  });
  it("explains a wrong password", () => {
    expect(friendlyAuthError({ message: "Invalid login credentials" })).toContain("غير صحيحة");
  });
  it("has a fallback", () => {
    expect(friendlyAuthError({ message: "Failed to fetch" })).toContain("تعذر");
  });
});
