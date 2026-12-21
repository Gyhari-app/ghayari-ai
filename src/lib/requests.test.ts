import { describe, expect, it } from "vitest";
import {
  availabilityLabel,
  carBlocker,
  insertOutcome,
  sentMessage,
  vehicleLabel,
  fitmentLabel,
  nextStatusOnReply,
  priceLabel,
  requestStatusLabel,
  requestTimeline,
  validatePhoto,
  validatePartRequest,
  validateReply,
  validateVehicle,
  type Availability,
  type RequestStatus,
} from "@/lib/requests";

const allStatuses: RequestStatus[] = [
  "open",
  "in_progress",
  "fulfilled",
  "closed",
  "offers_received",
  "supplier_chosen",
  "cancelled",
];
const allAvailability: Availability[] = ["in_stock", "low_stock", "out_of_stock", "on_request", "unknown"];

describe("labels", () => {
  it("every RequestStatus has a non-empty Arabic label", () => {
    for (const s of allStatuses) expect(requestStatusLabel[s]?.length).toBeGreaterThan(0);
    expect(Object.keys(requestStatusLabel).sort()).toEqual([...allStatuses].sort());
    expect(requestStatusLabel.open).toBe("مفتوح");
    expect(requestStatusLabel.offers_received).toBe("وصلت عروض");
    expect(requestStatusLabel.supplier_chosen).toBe("تم اختيار المورد");
    expect(requestStatusLabel.fulfilled).toBe("تم التنفيذ");
    expect(requestStatusLabel.cancelled).toBe("ملغي");
    expect(requestStatusLabel.in_progress).toBe("قيد المعالجة");
    expect(requestStatusLabel.closed).toBe("مغلق");
  });

  it("every Availability has a non-empty Arabic label", () => {
    for (const a of allAvailability) expect(availabilityLabel[a]?.length).toBeGreaterThan(0);
    expect(Object.keys(availabilityLabel).sort()).toEqual([...allAvailability].sort());
    expect(availabilityLabel.in_stock).toBe("متوفر");
    expect(availabilityLabel.low_stock).toBe("كمية محدودة");
    expect(availabilityLabel.out_of_stock).toBe("غير متوفر");
    expect(availabilityLabel.on_request).toBe("حسب الطلب");
    expect(availabilityLabel.unknown).toBe("غير محدد");
  });

  it("timeline is the customer-facing happy path", () => {
    expect(requestTimeline).toEqual(["open", "offers_received", "supplier_chosen", "fulfilled"]);
  });
});

describe("nextStatusOnReply", () => {
  it("moves open to offers_received", () => {
    expect(nextStatusOnReply("open")).toBe("offers_received");
  });
  it("leaves every other status unchanged", () => {
    for (const s of allStatuses.filter((x) => x !== "open")) expect(nextStatusOnReply(s)).toBe(s);
    expect(nextStatusOnReply("fulfilled")).toBe("fulfilled");
  });
});

describe("priceLabel", () => {
  it("null means price on contact", () => {
    expect(priceLabel(null)).toBe("السعر عند التواصل");
  });
  it("0 is a real price", () => {
    expect(priceLabel(0)).not.toBe("السعر عند التواصل");
    expect(priceLabel(0).length).toBeGreaterThan(0);
  });
  it("non-finite or missing price is treated like null", () => {
    const onContact = priceLabel(null);
    expect(priceLabel(Number.NaN)).toBe(onContact);
    expect(priceLabel(undefined)).toBe(onContact);
    expect(priceLabel(Number.POSITIVE_INFINITY)).toBe(onContact);
    expect(priceLabel(Number.NEGATIVE_INFINITY)).toBe(onContact);
  });
  it("null currency falls back to the default currency", () => {
    expect(priceLabel(250, null)).toBe(priceLabel(250));
    expect(priceLabel(250, undefined)).toBe(priceLabel(250));
  });
  it("formats a normal price with currency", () => {
    expect(priceLabel(250.5)).toMatch(/250/);
    expect(priceLabel(250, "USD")).not.toBe(priceLabel(250));
  });
});

describe("fitmentLabel", () => {
  it("unverified defaults to unconfirmed", () => {
    expect(fitmentLabel(null)).toBe("غير مؤكدة");
    expect(fitmentLabel("")).toBe("غير مؤكدة");
    expect(fitmentLabel("   ")).toBe("غير مؤكدة");
  });
  it("verified shows the source", () => {
    expect(fitmentLabel("TecDoc")).toBe("مطابقة مؤكدة (المصدر: TecDoc)");
  });
});

describe("validateReply", () => {
  const base = { price: "", leadTimeHours: "", note: "" };

  it("empty everything is ok with null price and lead time", () => {
    expect(validateReply(base)).toEqual({ ok: true, value: { price: null, leadTimeHours: null, note: "" } });
  });
  it("rejects negative price with an Arabic error", () => {
    const r = validateReply({ ...base, price: "-5" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/[\u0600-\u06FF]/);
  });
  it("rejects non-numeric and non-finite price", () => {
    expect(validateReply({ ...base, price: "abc" }).ok).toBe(false);
    expect(validateReply({ ...base, price: "Infinity" }).ok).toBe(false);
  });
  it("accepts zero price", () => {
    expect(validateReply({ ...base, price: "0" })).toEqual({ ok: true, value: { price: 0, leadTimeHours: null, note: "" } });
  });
  it("normalizes Arabic-Indic digits", () => {
    const r = validateReply({ ...base, price: "٢٥٠", leadTimeHours: "٢٤" });
    expect(r).toEqual({ ok: true, value: { price: 250, leadTimeHours: 24, note: "" } });
  });
  it("normalizes Eastern Arabic-Indic digits and Arabic decimal separator", () => {
    const r = validateReply({ ...base, price: "۱۲۰٫۵۰" });
    expect(r).toEqual({ ok: true, value: { price: 120.5, leadTimeHours: null, note: "" } });
  });
  it("accepts up to 2 decimals, rejects more", () => {
    expect(validateReply({ ...base, price: "10.25" }).ok).toBe(true);
    const r = validateReply({ ...base, price: "10.255" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/[\u0600-\u06FF]/);
  });
  it("lead time must be a non-negative integer", () => {
    expect(validateReply({ ...base, leadTimeHours: "0" }).ok).toBe(true);
    expect(validateReply({ ...base, leadTimeHours: "-1" }).ok).toBe(false);
    expect(validateReply({ ...base, leadTimeHours: "1.5" }).ok).toBe(false);
    expect(validateReply({ ...base, leadTimeHours: "x" }).ok).toBe(false);
  });
  it("never yields negative zero", () => {
    for (const price of ["-0", "-0.00", "-٠"]) {
      const r = validateReply({ ...base, price });
      expect(r.ok).toBe(true);
      if (r.ok) expect(Object.is(r.value.price, 0)).toBe(true);
    }
  });
  it("uses the corrected wording for an invalid price", () => {
    const r = validateReply({ ...base, price: "abc" });
    expect(r).toEqual({ ok: false, error: "السعر غير صالح، أدخل رقماً صالحاً" });
  });
  it("huge digit strings get a clear bound error, not a misleading one", () => {
    const huge = validateReply({ ...base, price: "9".repeat(400) });
    expect(huge.ok).toBe(false);
    if (!huge.ok) {
      expect(huge.error).toMatch(/[\u0600-\u06FF]/);
      expect(huge.error).not.toBe("السعر يجب أن يكون صفراً أو أكثر");
    }
    expect(validateReply({ ...base, price: "1000000" }).ok).toBe(true);
    expect(validateReply({ ...base, price: "1000000.01" }).ok).toBe(false);
    expect(validateReply({ ...base, price: "10000000" }).ok).toBe(false);
  });
  it("caps lead time at the database maximum of 8760 hours", () => {
    expect(validateReply({ ...base, leadTimeHours: "8760" }).ok).toBe(true);
    expect(validateReply({ ...base, leadTimeHours: "8761" })).toEqual({ ok: false, error: "مدة التجهيز كبيرة جداً (الحد الأقصى ٨٧٦٠ ساعة)" });
  });
  it("rejects lead times beyond the safe integer range", () => {
    const r = validateReply({ ...base, leadTimeHours: "9".repeat(30) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/[\u0600-\u06FF]/);
    expect(validateReply({ ...base, leadTimeHours: "9007199254740992" }).ok).toBe(false);
    expect(validateReply({ ...base, leadTimeHours: "9007199254740991" }).ok).toBe(false);
  });
  it("strips bidi marks from price, lead time and note", () => {
    const r = validateReply({ price: "\u200F٢٥٠\u200E", leadTimeHours: "\u200E24\u200F", note: "\u200Fمرحبا\u200E" });
    expect(r).toEqual({ ok: true, value: { price: 250, leadTimeHours: 24, note: "مرحبا" } });
  });
  it("trims note and caps at 1000 chars", () => {
    const r = validateReply({ ...base, note: "  مرحبا  " });
    expect(r).toEqual({ ok: true, value: { price: null, leadTimeHours: null, note: "مرحبا" } });
    expect(validateReply({ ...base, note: "a".repeat(1000) }).ok).toBe(true);
    expect(validateReply({ ...base, note: "a".repeat(1001) }).ok).toBe(false);
  });
});

describe("validatePhoto", () => {
  const MAX = 5 * 1024 * 1024;
  it("rejects non-image types", () => {
    const r = validatePhoto({ type: "application/pdf", size: 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/[\u0600-\u06FF]/);
  });
  it("rejects over 5 MiB, accepts exactly 5 MiB", () => {
    const r = validatePhoto({ type: "image/png", size: MAX + 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/[\u0600-\u06FF]/);
    expect(validatePhoto({ type: "image/png", size: MAX })).toEqual({ ok: true });
  });
  it("rejects sizes that are not positive finite numbers", () => {
    for (const size of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const r = validatePhoto({ type: "image/png", size });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/[\u0600-\u06FF]/);
    }
    expect(validatePhoto({ type: "image/png", size: 1 })).toEqual({ ok: true });
  });
  it("accepts jpeg, png, webp", () => {
    for (const t of ["image/jpeg", "image/png", "image/webp"]) expect(validatePhoto({ type: t, size: 1000 })).toEqual({ ok: true });
    expect(validatePhoto({ type: "image/gif", size: 1000 }).ok).toBe(false);
  });
});

describe("validateVehicle", () => {
  const car = { make: " تويوتا ", model: "كامري", year: "" };
  it("trims and allows an empty year", () => {
    expect(validateVehicle(car)).toEqual({ ok: true, value: { make: "تويوتا", model: "كامري", year: null } });
  });
  it("accepts Arabic digits and the year bounds", () => {
    expect(validateVehicle({ ...car, year: "٢٠٢٢" })).toMatchObject({ ok: true, value: { year: 2022 } });
    expect(validateVehicle({ ...car, year: "1950" }).ok).toBe(true);
    expect(validateVehicle({ ...car, year: "2100" }).ok).toBe(true);
  });
  it("rejects out-of-range values", () => {
    for (const year of ["1949", "2101", "20.5", "abc"]) expect(validateVehicle({ ...car, year }).ok).toBe(false);
    expect(validateVehicle({ ...car, make: "  " }).ok).toBe(false);
    expect(validateVehicle({ ...car, model: "a".repeat(81) }).ok).toBe(false);
  });
});

describe("validatePartRequest", () => {
  const input = { partName: "صدام", phone: "0501234567", notes: " " };
  it("returns trimmed values with empty notes as null", () => {
    expect(validatePartRequest(input)).toEqual({ ok: true, value: { partName: "صدام", phone: "0501234567", notes: null } });
  });
  it("enforces the database limits", () => {
    expect(validatePartRequest({ ...input, partName: "a" }).ok).toBe(false);
    expect(validatePartRequest({ ...input, partName: "a".repeat(201) }).ok).toBe(false);
    expect(validatePartRequest({ ...input, phone: " 123456 " }).ok).toBe(false);
    expect(validatePartRequest({ ...input, phone: "1".repeat(33) }).ok).toBe(false);
    expect(validatePartRequest({ ...input, notes: "a".repeat(2001) }).ok).toBe(false);
  });
});

describe("vehicleLabel", () => {
  it("omits a missing year", () => {
    expect(vehicleLabel({ make: "تويوتا", model: "كامري", year: 2020 })).toBe("تويوتا كامري 2020");
    expect(vehicleLabel({ make: "تويوتا", model: "كامري", year: null })).toBe("تويوتا كامري");
  });
});

describe("carBlocker", () => {
  it("blocks while a new car is unsaved, even with a car selected", () => {
    expect(carBlocker(true, true)).toContain("احفظ السيارة الجديدة");
  });
  it("blocks without a car", () => {
    expect(carBlocker(false, false)).toContain("احفظ سيارتك");
  });
  it("allows a selected car with the add form closed", () => {
    expect(carBlocker(true, false)).toBeNull();
  });
});

describe("insertOutcome and sentMessage", () => {
  it("separates a new insert, an earlier one and a failure", () => {
    expect(insertOutcome(null)).toBe("new");
    expect(insertOutcome({ code: "23505" })).toBe("earlier");
    expect(insertOutcome({ code: "42501" })).toBe("failed");
    expect(insertOutcome({})).toBe("failed");
  });
  it("does not report plain success for an earlier version", () => {
    expect(sentMessage(true)).toContain("النسخة السابقة");
    expect(sentMessage(true)).not.toContain("بنجاح");
    expect(sentMessage(false)).toBe("وصل طلبك بنجاح.");
  });
});
