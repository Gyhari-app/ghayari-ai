export type RequestStatus =
  | "open"
  | "in_progress"
  | "fulfilled"
  | "closed"
  | "offers_received"
  | "supplier_chosen"
  | "cancelled";

export type Availability = "in_stock" | "low_stock" | "out_of_stock" | "on_request" | "unknown";

export const requestStatusLabel: Record<RequestStatus, string> = {
  open: "مفتوح",
  offers_received: "وصلت عروض",
  supplier_chosen: "تم اختيار المورد",
  fulfilled: "تم التنفيذ",
  cancelled: "ملغي",
  in_progress: "قيد المعالجة",
  closed: "مغلق",
};

export const availabilityLabel: Record<Availability, string> = {
  in_stock: "متوفر",
  low_stock: "كمية محدودة",
  out_of_stock: "غير متوفر",
  on_request: "حسب الطلب",
  unknown: "غير محدد",
};

/** Customer-facing happy path; cancelled and legacy statuses are not on it. */
export const requestTimeline: RequestStatus[] = ["open", "offers_received", "supplier_chosen", "fulfilled"];

export function nextStatusOnReply(current: RequestStatus): RequestStatus {
  return current === "open" ? "offers_received" : current;
}

const DEFAULT_CURRENCY = "AED";

export function priceLabel(price: number | null | undefined, currency?: string | null): string {
  if (price === null || price === undefined || !Number.isFinite(price)) return "السعر عند التواصل";
  return new Intl.NumberFormat("ar-AE", { style: "currency", currency: currency ?? DEFAULT_CURRENCY, maximumFractionDigits: 2 }).format(price);
}

export function fitmentLabel(verifiedSource: string | null): string {
  const source = verifiedSource?.trim();
  return source ? `مطابقة مؤكدة (المصدر: ${source})` : "غير مؤكدة";
}

/** U+200E (LRM) and U+200F (RLM) are invisible and often pasted in with Arabic text. */
const BIDI_MARKS = /[\u200E\u200F]/g;

function normalizeDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, ".")
    .replace(BIDI_MARKS, "")
    .trim();
}

const NOTE_MAX = 1000;
const PRICE_MAX = 1_000_000;
/** Matches part_request_replies_lead_time_check. */
const LEAD_TIME_MAX_HOURS = 8760;

export function validateReply(input: { price: string; leadTimeHours: string; note: string }):
  | { ok: true; value: { price: number | null; leadTimeHours: number | null; note: string } }
  | { ok: false; error: string } {
  const priceText = normalizeDigits(input.price);
  let price: number | null = null;
  if (priceText !== "") {
    if (!/^-?\d+(\.\d+)?$/.test(priceText)) return { ok: false, error: "السعر غير صالح، أدخل رقماً صالحاً" };
    price = Number(priceText) + 0; // "-0" parses to -0; adding 0 normalizes it to +0
    if (price < 0) return { ok: false, error: "السعر يجب أن يكون صفراً أو أكثر" };
    if (!Number.isFinite(price) || price > PRICE_MAX) return { ok: false, error: "السعر كبير جداً (الحد الأقصى ١٬٠٠٠٬٠٠٠)" };
    if ((priceText.split(".")[1] ?? "").length > 2) return { ok: false, error: "السعر يقبل خانتين عشريتين كحد أقصى" };
  }

  const leadText = normalizeDigits(input.leadTimeHours);
  let leadTimeHours: number | null = null;
  if (leadText !== "") {
    if (!/^\d+$/.test(leadText)) return { ok: false, error: "مدة التجهيز يجب أن تكون عدداً صحيحاً من الساعات" };
    leadTimeHours = Number(leadText);
    if (leadTimeHours > LEAD_TIME_MAX_HOURS) return { ok: false, error: "مدة التجهيز كبيرة جداً (الحد الأقصى ٨٧٦٠ ساعة)" };
  }

  const note = input.note.replace(BIDI_MARKS, "").trim();
  if (note.length > NOTE_MAX) return { ok: false, error: "الملاحظة طويلة جداً (الحد الأقصى ١٠٠٠ حرف)" };

  return { ok: true, value: { price, leadTimeHours, note } };
}

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export function validatePhoto(file: { type: string; size: number }): { ok: true } | { ok: false; error: string } {
  if (!PHOTO_TYPES.includes(file.type)) return { ok: false, error: "نوع الملف غير مدعوم، ارفع صورة بصيغة JPG أو PNG أو WebP" };
  if (!Number.isFinite(file.size) || file.size <= 0) return { ok: false, error: "حجم الصورة غير صالح" };
  if (file.size > PHOTO_MAX_BYTES) return { ok: false, error: "حجم الصورة أكبر من ٥ ميغابايت" };
  return { ok: true };
}

/** Postgres length() counts code points, not UTF-16 units. */
const charCount = (value: string) => [...value].length;

/** Limits match the customer_vehicles and marketplace_part_requests checks. */
export function validateVehicle(input: { make: string; model: string; year: string }):
  | { ok: true; value: { make: string; model: string; year: number | null } }
  | { ok: false; error: string } {
  const make = input.make.replace(BIDI_MARKS, "").trim();
  const model = input.model.replace(BIDI_MARKS, "").trim();
  const yearText = normalizeDigits(input.year);
  if (!make || charCount(make) > 80) return { ok: false, error: "أدخل ماركة السيارة (من حرف إلى ٨٠ حرفاً)" };
  if (!model || charCount(model) > 80) return { ok: false, error: "أدخل موديل السيارة (من حرف إلى ٨٠ حرفاً)" };
  if (yearText === "") return { ok: true, value: { make, model, year: null } };
  const year = Number(yearText);
  if (!/^\d{4}$/.test(yearText) || year < 1950 || year > 2100) return { ok: false, error: "سنة الصنع يجب أن تكون بين ١٩٥٠ و٢١٠٠" };
  return { ok: true, value: { make, model, year } };
}

export function validatePartRequest(input: { partName: string; phone: string; notes: string }):
  | { ok: true; value: { partName: string; phone: string; notes: string | null } }
  | { ok: false; error: string } {
  const partName = input.partName.replace(BIDI_MARKS, "").trim();
  const phone = normalizeDigits(input.phone);
  const notes = input.notes.replace(BIDI_MARKS, "").trim();
  if (charCount(partName) < 2 || charCount(partName) > 200) return { ok: false, error: "اكتب اسم القطعة (من حرفين إلى ٢٠٠ حرف)" };
  if (charCount(phone) < 7 || charCount(phone) > 32) return { ok: false, error: "أدخل رقم هاتف صالحاً (من ٧ إلى ٣٢ خانة)" };
  if (charCount(notes) > 2000) return { ok: false, error: "الملاحظات طويلة جداً (الحد الأقصى ٢٠٠٠ حرف)" };
  return { ok: true, value: { partName, phone, notes: notes || null } };
}

export function vehicleLabel(v: { make: string; model: string; year: number | null }): string {
  return [v.make, v.model, v.year].filter(Boolean).join(" ");
}

/** Why the request cannot be sent yet for this car selection, or null. */
export function carBlocker(hasVehicle: boolean, addingCar: boolean): string | null {
  // An open add-car form means the customer may expect the new car, not the selected one.
  if (addingCar) return "احفظ السيارة الجديدة أو أغلق نموذج الإضافة قبل إرسال الطلب.";
  if (!hasVehicle) return "احفظ سيارتك أولاً ثم أرسل الطلب.";
  return null;
}

/** "earlier": this id was saved by a previous attempt, so what is stored may predate later edits. */
export function insertOutcome(error: { code?: string } | null): "new" | "earlier" | "failed" {
  if (!error) return "new";
  return error.code === "23505" ? "earlier" : "failed";
}

export function sentMessage(earlier: boolean): string {
  return earlier
    ? "أُرسلت النسخة السابقة من طلبك. أي تعديل على السيارة أو بيانات الطلب بعد المحاولة الأولى لم يُحفظ."
    : "وصل طلبك بنجاح.";
}
