import { describe, expect, it } from "vitest";
import { canChoose, chooseErrorMessage, isUuid, leadTimeLabel, offeredReplies, timelineView } from "./request-detail";

describe("isUuid", () => {
  it("accepts a uuid and rejects anything else", () => {
    expect(isUuid("3f2b8c1e-9a4d-4e6f-8b2a-1c5d7e9f0a3b")).toBe(true);
    expect(isUuid("abc")).toBe(false);
    expect(isUuid("")).toBe(false);
  });
});

describe("timelineView", () => {
  const states = (status: Parameters<typeof timelineView>[0]) => {
    const view = timelineView(status);
    return view.kind === "steps" ? view.steps.map((s) => s.state) : null;
  };

  it("marks the current step on the happy path", () => {
    expect(states("open")).toEqual(["current", "todo", "todo", "todo"]);
    expect(states("offers_received")).toEqual(["done", "current", "todo", "todo"]);
    expect(states("supplier_chosen")).toEqual(["done", "done", "current", "todo"]);
    expect(states("fulfilled")).toEqual(["done", "done", "done", "current"]);
  });

  it("shows off-path statuses with their own label and no progress", () => {
    expect(timelineView("in_progress")).toEqual({ kind: "off", label: "قيد المعالجة" });
    expect(timelineView("closed")).toEqual({ kind: "off", label: "مغلق" });
    expect(timelineView("cancelled")).toEqual({ kind: "off", label: "ملغي" });
  });
});

describe("offeredReplies", () => {
  it("drops withdrawn replies and keeps declined ones", () => {
    const replies = [{ status: "sent" }, { status: "withdrawn" }, { status: "declined" }, { status: "chosen" }] as const;
    expect(offeredReplies([...replies]).map((r) => r.status)).toEqual(["sent", "declined", "chosen"]);
  });
});

describe("canChoose", () => {
  it("allows only a sent reply on a request still awaiting a choice", () => {
    expect(canChoose("open", "sent")).toBe(true);
    expect(canChoose("offers_received", "sent")).toBe(true);
    expect(canChoose("offers_received", "withdrawn")).toBe(false);
    expect(canChoose("offers_received", "declined")).toBe(false);
    for (const status of ["supplier_chosen", "fulfilled", "cancelled", "closed", "in_progress"] as const) {
      expect(canChoose(status, "sent")).toBe(false);
    }
  });
});

describe("chooseErrorMessage", () => {
  it("has its own Arabic message for each choose_reply error", () => {
    expect(chooseErrorMessage("P0002")).toBe("هذا العرض لم يعد متاحاً.");
    expect(chooseErrorMessage("55000")).toBe("تم اختيار مورد لهذا الطلب مسبقاً، أو أن الطلب مغلق.");
    expect(chooseErrorMessage("42501")).toBe("لا تملك صلاحية اختيار عرض لهذا الطلب.");
    expect(chooseErrorMessage(undefined)).toBe("تعذر تأكيد الاختيار. تحقق من حالة الطلب ثم حاول مجدداً.");
  });
});

describe("leadTimeLabel", () => {
  it("never invents a lead time", () => {
    expect(leadTimeLabel(null)).toBe("غير محددة");
    expect(leadTimeLabel(0)).toBe("0 ساعة");
    expect(leadTimeLabel(48)).toBe("48 ساعة");
  });
});
