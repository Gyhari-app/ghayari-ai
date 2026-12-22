import { describe, expect, it } from "vitest";
import { supportEmail } from "./support";

describe("supportEmail", () => {
  it("returns a trimmed address", () => {
    expect(supportEmail(" help@example.com ")).toBe("help@example.com");
  });
  it("returns null when unset or malformed", () => {
    for (const value of [undefined, "", "help", "help@example", "a@b.com?bcc=c@d.com", "a@b.com, c@d.com"]) {
      expect(supportEmail(value)).toBeNull();
    }
  });
});
