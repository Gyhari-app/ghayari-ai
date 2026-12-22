"use client";

import Link from "next/link";
import useSWR from "swr";
import { createClient } from "@/lib/supabase/client";
import { SiteLogo } from "@/components/garage/site-logo";
import { AdminNav } from "@/components/garage/admin-nav";
import { qualityIssues, type QualityInput } from "@/lib/catalog-quality";

type Row = QualityInput & { id: string; title: string; is_published: boolean };
const supabase = createClient();

async function load(): Promise<Row[] | null> {
  const { data: { user } } = await supabase.auth.getUser();
  // الصلاحية الفعلية تفرضها سياسات RLS؛ هذا الفحص للعرض فقط.
  if (user?.app_metadata?.role !== "admin") return null;
  const { data, error } = await supabase
    .from("catalog_products")
    .select("id,title,title_ar,brand,manufacturer,description,image_url,category_id,source_id,is_published,catalog_product_numbers(number_type),catalog_vehicle_fitments(verified,verification_source),catalog_supplier_offers(is_active,price,retrieved_at)")
    .order("updated_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data ?? []) as unknown as Row[];
}

export default function QualityPage() {
  const { data, error, isLoading } = useSWR("ghayari-quality", load, { refreshInterval: 5 * 60_000 });
  const rows = (data ?? []).map((r) => ({ ...r, issues: qualityIssues(r) })).sort((a, b) => b.issues.length - a.issues.length);
  const complete = rows.filter((r) => r.issues.length === 0).length;

  return <main className="supplier-admin" dir="rtl">
    <header><Link href="/" className="supplier-brand"><SiteLogo /></Link></header>
    <section className="supplier-admin-heading"><h1>جودة الكتالوج</h1><AdminNav /><p>يتجدد الفحص كل خمس دقائق ما دامت الصفحة مفتوحة.{data && rows.length > 0 ? ` المكتمل: ${complete} من ${rows.length}${rows.length === 500 ? " (آخر 500 منتج فقط)" : ""}.` : ""}</p></section>
    {isLoading && <p>جارٍ الفحص…</p>}
    {error && <div className="supplier-message">تعذر تحميل الكتالوج. حدّث الصفحة.</div>}
    {data === null && <div className="supplier-admin-denied"><b>هذه الصفحة مخصصة لإدارة زهاب.</b><Link href="/login">تسجيل الدخول</Link></div>}
    {data && rows.length === 0 && <div className="supplier-admin-empty"><b>لا توجد منتجات بعد</b></div>}
    <section className="supplier-admin-list">{rows.map((r) => <article className="supplier-admin-card" key={r.id}>
      <div className="supplier-admin-card-top"><div><h2>{r.title_ar || r.title}</h2><span>{r.is_published ? "منشور" : "غير منشور"}</span></div><span className={"supplier-status " + (r.issues.length ? "under_review" : "approved")}>{r.issues.length ? `${r.issues.length} ملاحظات` : "مكتمل"}</span></div>
      {r.issues.length > 0 && <div className="supplier-admin-details">{r.issues.map((i) => <span key={i}>• {i}</span>)}</div>}
    </article>)}</section>
  </main>;
}
