import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ArrowRight, ArrowLeft, Wrench, ShieldCheck, TriangleAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { isStale } from "@/lib/catalog-quality";
import { canonical } from "@/lib/seo";
import { formatAED, formatDay } from "@/lib/format";

type Part = {
  id: string; title: string; title_ar: string | null; brand: string | null; manufacturer: string | null;
  normalized_mpn: string | null; image_url: string | null; description: string | null; retrieved_at: string | null;
  catalog_categories: { name_ar: string } | null;
  catalog_product_numbers: { id: string; number_type: string; number: string; brand: string | null }[];
  catalog_vehicle_fitments: { id: string; make: string; model: string; year_from: number | null; year_to: number | null; engine: string | null; verified: boolean; verification_source: string | null }[];
  catalog_supplier_offers: { id: string; price: number | null; availability_status: string; quantity_available: number | null; lead_time_hours: number | null; retrieved_at: string | null }[];
};

const NUMBER_TYPES: Record<string, string> = { oem: "رقم الوكالة (OEM)", mpn: "رقم المصنّع (MPN)", aftermarket: "رقم بديل", supersession: "رقم محدّث" };
const AVAILABILITY: Record<string, string> = { in_stock: "متوفر", low_stock: "كمية محدودة", out_of_stock: "غير متوفر", on_request: "عند الطلب", unknown: "التوفر غير معروف" };

const getPart = cache(async (id: string): Promise<Part | null> => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("catalog_products")
    .select("id,title,title_ar,brand,manufacturer,normalized_mpn,image_url,description,retrieved_at,catalog_categories(name_ar),catalog_product_numbers(id,number_type,number,brand),catalog_vehicle_fitments(id,make,model,year_from,year_to,engine,verified,verification_source),catalog_supplier_offers(id,price,availability_status,quantity_available,lead_time_hours,retrieved_at)")
    .eq("id", id)
    .eq("is_published", true)
    .eq("catalog_supplier_offers.is_active", true)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as Part | null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const part = await getPart((await params).id);
  if (!part) return { title: "القطعة غير موجودة | زهاب" };
  const name = part.title_ar || part.title;
  return {
    title: `${name} | زهاب`,
    ...canonical(`/parts/${part.id}`),
    description: part.description?.trim().slice(0, 160) || `${name}${part.brand ? ` من ${part.brand}` : ""}: أرقام القطعة والسيارات المتوافقة المؤكدة وعروض الموردين إن وجدت.`,
  };
}

export default async function PartPage({ params }: { params: Promise<{ id: string }> }) {
  const part = await getPart((await params).id);
  if (!part) notFound();
  const name = part.title_ar || part.title;
  // حتى للمشرف: لا يُعرض للعميل إلا التوافق المؤكد.
  const fitments = part.catalog_vehicle_fitments.filter((f) => f.verified && f.verification_source?.trim());
  const offers = [...part.catalog_supplier_offers].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  const specs = [
    ["الماركة", part.brand], ["المصنّع", part.manufacturer], ["التصنيف", part.catalog_categories?.name_ar],
    ["رقم المصنّع", part.normalized_mpn], ["الاسم الأصلي", part.title_ar ? part.title : null],
    ["آخر تحديث للبيانات", part.retrieved_at ? formatDay(part.retrieved_at) : null],
  ];

  return <main className="gh-part" dir="rtl">
    <header className="gh-part-header">
      <Link href="/" className="gh-brand"><Image src="/zehab-logo.png" alt="شعار زهاب" width={42} height={27} className="gh-brand-logo" unoptimized/><span><b>زهاب</b><small>ZEHAB MARKET</small></span></Link>
      <Link href="/#catalog" className="gh-part-back"><ArrowRight size={16} /> العودة للكتالوج</Link>
    </header>

    <section className="gh-part-top">
      <div className="gh-part-photo">
        {part.image_url
          ? <a href={part.image_url} target="_blank" rel="noopener noreferrer" aria-label="عرض الصورة بحجمها الكامل"><Image src={part.image_url} alt={name} width={800} height={600} unoptimized priority /></a>
          : <div className="gh-part-placeholder"><Wrench size={44} /><span>لا توجد صورة بعد</span></div>}
      </div>
      <div>
        <span className="gh-eyebrow">{part.brand || part.manufacturer || "قطعة غيار"}</span>
        <h1>{name}</h1>
        {part.description && <p className="gh-part-desc">{part.description}</p>}
        <dl className="gh-part-specs">{specs.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd dir="auto">{v}</dd></div>)}</dl>
        <Link className="gh-part-cta" href={`/?request=${encodeURIComponent(name)}${part.normalized_mpn ? `&mpn=${encodeURIComponent(part.normalized_mpn)}` : ""}`}>اطلب هذه القطعة <ArrowLeft size={16} /></Link>
      </div>
    </section>

    <section className="gh-part-block">
      <h2>أرقام القطعة</h2>
      {part.catalog_product_numbers.length === 0 ? <p>لم تُسجّل أرقام لهذه القطعة بعد.</p> :
        <ul className="gh-part-list">{part.catalog_product_numbers.map((n) => <li key={n.id}><span>{NUMBER_TYPES[n.number_type] ?? n.number_type}{n.brand ? ` · ${n.brand}` : ""}</span><b dir="ltr">{n.number}</b></li>)}</ul>}
    </section>

    <section className="gh-part-block">
      <h2>السيارات المتوافقة</h2>
      {fitments.length === 0
        ? <p className="gh-part-warn"><TriangleAlert size={16} /> لا يوجد توافق مؤكد لهذه القطعة. أرسل بيانات سيارتك ورقم الهيكل قبل الشراء.</p>
        : <ul className="gh-part-list">{fitments.map((f) => <li key={f.id}><span><ShieldCheck size={14} /> {f.make} {f.model}{f.engine ? ` · ${f.engine}` : ""}<small>المصدر: {f.verification_source}</small></span><b dir="ltr">{f.year_from ?? "?"} – {f.year_to ?? "?"}</b></li>)}</ul>}
    </section>

    <section className="gh-part-block">
      <h2>العروض</h2>
      {offers.length === 0 ? <p>لا يوجد عرض حالياً. اطلب القطعة لنستفسر عن السعر.</p> :
        <ul className="gh-part-list">{offers.map((o) => <li key={o.id}><span>{AVAILABILITY[o.availability_status] ?? o.availability_status}{o.quantity_available != null ? ` · الكمية ${o.quantity_available}` : ""}{o.lead_time_hours != null ? ` · التجهيز خلال ${o.lead_time_hours} ساعة` : ""}<small>{o.retrieved_at ? `تاريخ البيانات: ${formatDay(o.retrieved_at)}` : "تاريخ البيانات غير مسجل"}{isStale(o.retrieved_at) ? " · يحتاج إلى تأكيد" : ""}</small></span><b>{o.price != null ? formatAED(o.price) : "اطلب السعر"}</b></li>)}</ul>}
    </section>

    <p className="gh-part-legal">الأسعار والتوفر من بيانات الموردين وقد تتغير، ويتم تأكيدها قبل إتمام الطلب. تأكد من مطابقة رقم القطعة ورقم هيكل سيارتك. أسماء وشعارات السيارات والماركات ملك لأصحابها، وذكرها لبيان التوافق فقط.</p>
  </main>;
}
