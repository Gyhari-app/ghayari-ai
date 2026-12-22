import { describe, expect, it } from "vitest";
import { adminActions, adminStatusErrorMessage } from "./admin-requests";

describe("adminActions", () => {
  it("offers cancel only before a supplier is chosen", () => {
    expect(adminActions("open")).toEqual(["cancelled"]);
    expect(adminActions("offers_received")).toEqual(["cancelled"]);
  });
  it("offers fulfil and cancel once a supplier is chosen or work is in progress", () => {
    expect(adminActions("supplier_chosen")).toEqual(["fulfilled", "cancelled"]);
    expect(adminActions("in_progress")).toEqual(["fulfilled", "cancelled"]);
  });
  it("offers nothing on final states", () => {
    expect(adminActions("fulfilled")).toEqual([]);
    expect(adminActions("cancelled")).toEqual([]);
    expect(adminActions("closed")).toEqual([]);
  });
});

describe("adminStatusErrorMessage", () => {
  it("tells the admin when the request changed underneath them", () => {
    expect(adminStatusErrorMessage("55000")).toContain("تغيّرت حالة الطلب");
  });
  it("names missing admin rights", () => {
    expect(adminStatusErrorMessage("42501")).toContain("صلاحية");
  });
  it("says the database is not ready when the function is missing", () => {
    expect(adminStatusErrorMessage("PGRST202")).toContain("غير مفعّل");
  });
  it("falls back to a generic message", () => {
    expect(adminStatusErrorMessage(undefined)).toContain("لم يتم تحديث");
  });
});
