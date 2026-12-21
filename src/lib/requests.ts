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

export function priceLabel(price: number | null, currency = "AED"): string {
  if (price === null) return "السعر عند التواصل";
  return new Intl.NumberFormat("ar-AE", { style: "currency", currency, maximumFractionDigits: 2 }).format(price);
}

export function fitmentLabel(verifiedSource: string | null): string {
  const source = verifiedSource?.trim();
  return source ? `مطابقة مؤكدة (المصدر: ${source})` : "غير مؤكدة";
}

function normalizeDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, ".")
    .trim();
}

const NOTE_MAX = 1000;

export function validateReply(input: { price: string; leadTimeHours: string; note: string }):
  | { ok: true; value: { price: number | null; leadTimeHours: number | null; note: string } }
  | { ok: false; error: string } {
  const priceText = normalizeDigits(input.price);
  let price: number | null = null;
  if (priceText !== "") {
    if (!/^-?\d+(\.\d+)?$/.test(priceText)) return { ok: false, error: "السعر غير صالح، أدخل رقماً صحيحاً" };
    price = Number(priceText);
    if (!Number.isFinite(price) || price < 0) return { ok: false, error: "السعر يجب أن يكون صفراً أو أكثر" };
    if ((priceText.split(".")[1] ?? "").length > 2) return { ok: false, error: "السعر يقبل خانتين عشريتين كحد أقصى" };
  }

  const leadText = normalizeDigits(input.leadTimeHours);
  let leadTimeHours: number | null = null;
  if (leadText !== "") {
    if (!/^\d+$/.test(leadText)) return { ok: false, error: "مدة التجهيز يجب أن تكون عدداً صحيحاً من الساعات" };
    leadTimeHours = Number(leadText);
  }

  const note = input.note.trim();
  if (note.length > NOTE_MAX) return { ok: false, error: "الملاحظة طويلة جداً (الحد الأقصى ١٠٠٠ حرف)" };

  return { ok: true, value: { price, leadTimeHours, note } };
}

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export function validatePhoto(file: { type: string; size: number }): { ok: true } | { ok: false; error: string } {
  if (!PHOTO_TYPES.includes(file.type)) return { ok: false, error: "نوع الملف غير مدعوم، ارفع صورة بصيغة JPG أو PNG أو WebP" };
  if (file.size > PHOTO_MAX_BYTES) return { ok: false, error: "حجم الصورة أكبر من ٥ ميغابايت" };
  return { ok: true };
}
