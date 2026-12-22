import { describe, expect, it } from "vitest";
import { requestPrefill } from "./request-prefill";

describe("requestPrefill", () => {
  it("is null when no part is named", () => {
    expect(requestPrefill("")).toBeNull();
    expect(requestPrefill("?request=%20&mpn=1")).toBeNull();
  });
  it("carries the part and its number", () => {
    expect(requestPrefill("?request=" + encodeURIComponent("فلتر زيت") + "&mpn=15208")).toEqual({ partName: "فلتر زيت", notes: "رقم القطعة: 15208" });
  });
  it("limits lengths to what the form accepts", () => {
    const out = requestPrefill(`?request=${"a".repeat(500)}&mpn=${"1".repeat(500)}`);
    expect(out?.partName).toHaveLength(200);
    expect(out?.notes).toHaveLength("رقم القطعة: ".length + 100);
  });
});
