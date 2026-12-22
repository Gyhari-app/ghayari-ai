// قواعد جودة الكتالوج. تُحسب عند كل عرض، فلا تحتاج إلى تشغيل يدوي.
export const STALE_AFTER_DAYS = 7;

export function isStale(retrievedAt: string | null, now = Date.now()) {
  if (!retrievedAt) return true;
  return now - new Date(retrievedAt).getTime() > STALE_AFTER_DAYS * 86_400_000;
}

export type QualityInput = {
  title_ar: string | null;
  brand: string | null;
  manufacturer: string | null;
  description: string | null;
  image_url: string | null;
  category_id: string | null;
  source_id: string | null;
  catalog_product_numbers: { number_type: string }[];
  catalog_vehicle_fitments: { verified: boolean; verification_source: string | null }[];
  catalog_supplier_offers: { is_active: boolean; price: number | null; retrieved_at: string | null }[];
};

export function qualityIssues(p: QualityInput, now = Date.now()): string[] {
  const issues: string[] = [];
  const offers = p.catalog_supplier_offers.filter((o) => o.is_active);
  if (!p.title_ar) issues.push("الاسم العربي ناقص");
  if (!p.brand && !p.manufacturer) issues.push("الماركة أو المصنّع ناقص");
  if (!p.description) issues.push("الوصف ناقص");
  if (!p.image_url) issues.push("الصورة ناقصة");
  if (!p.category_id) issues.push("التصنيف ناقص");
  if (!p.source_id) issues.push("مصدر البيانات غير مسجل");
  if (!p.catalog_product_numbers.some((n) => n.number_type === "oem" || n.number_type === "mpn")) issues.push("لا يوجد رقم OEM أو MPN");
  if (!p.catalog_vehicle_fitments.some((f) => f.verified && f.verification_source?.trim())) issues.push("لا يوجد توافق مؤكد");
  if (p.catalog_vehicle_fitments.some((f) => f.verified && !f.verification_source?.trim())) issues.push("توافق مؤكد بلا مصدر تحقق");
  if (offers.length === 0) issues.push("لا يوجد عرض فعّال");
  else if (offers.some((o) => isStale(o.retrieved_at, now))) issues.push(`عرض لم يُحدّث منذ ${STALE_AFTER_DAYS} أيام أو أكثر`);
  if (offers.some((o) => o.price == null)) issues.push("عرض بلا سعر");
  return issues;
}
