"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { createClient } from "@/lib/supabase/client";
import { requestPrefill, type RequestPrefill } from "@/lib/request-prefill";
import { useCustomer } from "@/components/garage/my-car";
import { RequestForm } from "@/components/garage/request-form";
import { Search, ShoppingBag, CarFront, ShieldCheck, Truck, Wrench, ArrowLeft, SlidersHorizontal, PackageSearch, Heart, MapPin, Sparkles, Menu, X, CircleHelp } from "lucide-react";

type Category = { id: string; slug: string; name_ar: string; name_en: string };
type Product = { id: string; title: string; title_ar: string | null; brand: string | null; manufacturer: string | null; image_url: string | null; normalized_mpn: string | null; description: string | null; category_id: string | null };
type Offer = { id: string; product_id: string; price: number | null; currency_code: string; availability_status: string; quantity_available: number | null; lead_time_hours: number | null };
type Catalog = { categories: Category[]; products: Product[]; offers: Offer[] };

const supabase = createClient();
const EMPTY_CATEGORIES: Category[] = [];
const EMPTY_PRODUCTS: Product[] = [];
const EMPTY_OFFERS: Offer[] = [];
const money = (value: number) => new Intl.NumberFormat("ar-AE", { style: "currency", currency: "AED", maximumFractionDigits: 0 }).format(value);
export function MarketplaceApp() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  // The dialog stays mounted after first use so closing it keeps what was typed.
  const [requestUsed, setRequestUsed] = useState(false);
  const router = useRouter();
  const customer = useCustomer().data;
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    setSigningOut(false);
  }

  const { data, error, isLoading } = useSWR<Catalog>("ghayari-marketplace-catalog", async () => {
    const [categoriesResult, productsResult] = await Promise.all([
      supabase.from("catalog_categories").select("id,slug,name_ar,name_en").eq("is_active", true).order("sort_order"),
      supabase.from("catalog_products").select("id,title,title_ar,brand,manufacturer,image_url,normalized_mpn,description,category_id,catalog_supplier_offers(id,product_id,price,currency_code,availability_status,quantity_available,lead_time_hours)").eq("is_published", true).eq("catalog_supplier_offers.is_active", true).order("updated_at", { ascending: false }).limit(60)
    ]);
    if (categoriesResult.error) throw categoriesResult.error;
    if (productsResult.error) throw productsResult.error;
    return { categories: categoriesResult.data ?? [], products: productsResult.data ?? [], offers: (productsResult.data ?? []).flatMap((p: { catalog_supplier_offers: Offer[] }) => p.catalog_supplier_offers) };
  }, { revalidateOnFocus: true });

  const categories = data?.categories ?? EMPTY_CATEGORIES;
  const products = data?.products ?? EMPTY_PRODUCTS;
  const offers = data?.offers ?? EMPTY_OFFERS;
  const filtered = useMemo(() => products.filter((p) => {
    const q = query.trim().toLocaleLowerCase();
    const text = [p.title, p.title_ar, p.brand, p.manufacturer, p.normalized_mpn].filter(Boolean).join(" ").toLocaleLowerCase();
    return (!q || text.includes(q)) && (category === "all" || p.category_id === category);
  }), [products, query, category]);

  const [prefill, setPrefill] = useState<RequestPrefill | null>(null);
  useEffect(() => {
    const found = requestPrefill(window.location.search);
    if (!found) return;
    const timer = window.setTimeout(() => {
      setPrefill(found);
      setRequestUsed(true);
      setRequestOpen(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function openRequest() {
    setRequestUsed(true);
    setRequestOpen(true);
  }

  return <main className="gh-page" dir="rtl">
    <div className="gh-topline"><span><MapPin size={13}/> الإمارات العربية المتحدة</span><span>قطع غيار أصلية وبديلة في مكان واحد</span></div>
    <header className="gh-header">
      <a className="gh-brand" href="#" aria-label="زهاب الصفحة الرئيسية"><Image src="/zehab-logo.png" alt="" width={42} height={27} className="gh-brand-logo" unoptimized/><span><b>زهاب</b><small>ZEHAB MARKET</small></span></a>
      <nav className={mobileMenu ? "gh-nav open" : "gh-nav"}><a href="#catalog" onClick={()=>setMobileMenu(false)}>اكتشف القطع</a><Link href="/requests" onClick={()=>setMobileMenu(false)} style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>طلباتي</Link><a href="#how" onClick={()=>setMobileMenu(false)}>كيف يعمل زهاب</a><Link href="/how-it-works" onClick={()=>setMobileMenu(false)} style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>كيف تطلب قطعة</Link><a href="#trust" onClick={()=>setMobileMenu(false)}>لماذا زهاب</a><a href="/suppliers" onClick={()=>setMobileMenu(false)}>للموردين والمتاجر</a>{customer?.isAdmin && <Link href="/admin" onClick={()=>setMobileMenu(false)} style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>الإدارة</Link>}</nav>
      <div className="gh-header-actions">{customer ? <button type="button" className="gh-login-link auth-link" onClick={signOut} disabled={signingOut}>تسجيل الخروج</button> : <a className="gh-login-link auth-link" href="/login">تسجيل الدخول</a>}<button className="gh-link-button" onClick={openRequest}>اطلب قطعة <ArrowLeft size={15}/></button><button className="gh-menu" aria-label="القائمة" onClick={()=>setMobileMenu(!mobileMenu)}>{mobileMenu ? <X/> : <Menu/>}</button></div>
    </header>

    <section className="gh-hero">
      <div className="gh-hero-copy">
        <div className="gh-kicker"><Sparkles size={14}/> سوق قطع السيارات الذكي في الإمارات</div>
        <h1>قطعتك المناسبة،<br/><em>من أول بحث.</em></h1>
        <p>ابحث عن قطع سيارتك، قارن الخيارات، واطلبها من شبكة متاجر وموردي قطع الغيار في الإمارات.</p>
        <div className="gh-hero-search"><Search size={19}/><input value={query} onChange={e=>{setQuery(e.target.value);setCategory("all");}} placeholder="ابحث باسم القطعة أو رقم OEM أو الماركة…" aria-label="ابحث عن قطع غيار"/><button onClick={()=>document.getElementById("catalog")?.scrollIntoView({behavior:"smooth"})}>ابحث الآن</button></div>
        <button type="button" className="gh-link-button" onClick={openRequest} style={{ minHeight: 44, marginTop: 14 }}>ايش تحتاج لسيارتك؟ <ArrowLeft size={15}/></button>
        <div className="gh-hero-points"><span><ShieldCheck size={15}/> بيانات وتوافق أوضح</span><span><Truck size={15}/> خيارات توريد محلية</span><span><ShoppingBag size={15}/> عروض متعددة</span></div>
      </div>
      <div className="gh-hero-visual"><div className="gh-orbit orbit-one"></div><div className="gh-orbit orbit-two"></div><div className="gh-car-scene"><div className="gh-car-glow"></div><div className="gh-car-shape"><div className="gh-car-window"></div><div className="gh-wheel wheel-a"></div><div className="gh-wheel wheel-b"></div></div><div className="gh-float-card card-top"><span className="gh-float-icon"><Wrench size={17}/></span><span><b>بحث برقم القطعة</b><small>OEM · MPN · بدائل</small></span></div><div className="gh-float-card card-bottom"><span className="gh-check">✓</span><span><b>توافق سيارتك أولاً</b><small>الموديل · السنة · المحرك</small></span></div></div></div>
    </section>

    <section className="gh-trust-strip" id="trust"><div><ShieldCheck/><span><b>معلومات موثوقة</b><small>مصادر وبيانات قابلة للتتبع</small></span></div><div><CarFront/><span><b>توافق أدق</b><small>اختيار القطعة حسب السيارة</small></span></div><div><Truck/><span><b>موردون متعددون</b><small>خيارات توريد ومقارنة</small></span></div><div><CircleHelp/><span><b>إذا لم تجدها</b><small>أرسل طلباً وسنبحث عنها</small></span></div></section>

    <section className="gh-catalog" id="catalog">
      <div className="gh-section-head"><div><span className="gh-eyebrow">اكتشف السوق</span><h2>ابحث عن القطعة التي تحتاجها</h2><p>كتالوج منظم يساعدك على الوصول إلى القطعة الصحيحة بسرعة.</p></div><button className="gh-outline-button" onClick={openRequest}>لم تجد قطعتك؟ <ArrowLeft size={15}/></button></div>
      <div className="gh-catalog-tools"><div className="gh-category-list"><button className={category==="all"?"selected":""} onClick={()=>setCategory("all")}>كل القطع</button>{categories.map(c=><button key={c.id} className={category===c.id?"selected":""} onClick={()=>setCategory(c.id)}>{c.name_ar}</button>)}</div><div className="gh-filter-label"><SlidersHorizontal size={15}/> حسب التصنيف · {filtered.length} نتيجة</div></div>
      {error && <div className="gh-state error">تعذر تحميل الكتالوج حالياً. حاول تحديث الصفحة بعد قليل.</div>}
      {isLoading && <div className="gh-product-grid">{[1,2,3,4].map(n=><div className="gh-skeleton" key={n}/>)}</div>}
      {!isLoading && !error && filtered.length>0 && <div className="gh-product-grid">{filtered.map(p=>{
        const offer=offers.filter(o=>o.product_id===p.id).sort((a,b)=>(a.price??Infinity)-(b.price??Infinity))[0];
        return <article className="gh-product-card" key={p.id}><div className="gh-product-image"><Link className="gh-product-link" href={`/parts/${p.id}`} aria-label={`تفاصيل ${p.title_ar||p.title}`} style={{width:"100%",height:"100%",display:"grid",placeItems:"center"}}>{p.image_url ? <Image src={p.image_url} alt={p.title_ar||p.title} width={400} height={300} unoptimized/> : <span className="gh-part-placeholder"><Wrench size={34}/><span>ZEHAB PARTS</span></span>}</Link><button className="gh-favorite" aria-label="إضافة للمفضلة"><Heart size={17}/></button></div><div className="gh-product-info"><span className="gh-product-brand">{p.brand||p.manufacturer||"قطعة غيار"}</span><h3><Link href={`/parts/${p.id}`}>{p.title_ar||p.title}</Link></h3><small className="gh-part-number" dir="ltr">{p.normalized_mpn||"رقم القطعة غير متوفر"}</small><div className="gh-product-bottom"><div>{offer?.price!=null ? <><b>{money(offer.price)}</b><small>{offer.availability_status==="in_stock"?"متوفر لدى المورد":"تحقق من التوفر"}</small></> : <><b>اطلب السعر</b><small>حسب عرض المورد</small></>}</div><button onClick={openRequest} aria-label="اطلب هذه القطعة"><ArrowLeft size={17}/></button></div></div></article>;
      })}</div>}
      {!isLoading && !error && filtered.length===0 && <div className="gh-empty"><div><PackageSearch size={32}/></div><h3>{products.length===0?"نعمل على تجهيز الكتالوج":"لم نعثر على نتائج مطابقة"}</h3><p>{products.length===0?"قاعدة البيانات جاهزة لاستقبال منتجات الموردين. يمكنك إرسال طلب القطعة وسنساعدك في الوصول إليها.":"جرّب رقماً أو اسماً آخر، أو أرسل طلباً خاصاً بالقطعة."}</p><button onClick={openRequest}>أرسل طلب قطعة <ArrowLeft size={15}/></button></div>}
    </section>

    <section className="gh-how" id="how"><div className="gh-how-title"><span className="gh-eyebrow">تجربة أسهل</span><h2>من البحث إلى القطعة،<br/>بخطوات واضحة.</h2></div><div className="gh-step"><b>01</b><Search/><h3>ابحث عن القطعة</h3><p>استخدم الاسم أو رقم القطعة أو بيانات سيارتك.</p></div><div className="gh-step"><b>02</b><SlidersHorizontal/><h3>قارن الخيارات</h3><p>استعرض التوفر والأسعار والعروض عند توفرها.</p></div><div className="gh-step"><b>03</b><Truck/><h3>اطلب بسهولة</h3><p>أرسل طلبك وساعدنا على إيجاد القطعة المناسبة.</p></div></section>

    <section className="gh-cta"><div><span className="gh-eyebrow">لأصحاب المتاجر والموردين</span><h2>هل تبيع قطع غيار السيارات؟<br/>انضم إلى شبكة زهاب.</h2><p>وسّع وصول منتجاتك إلى عملاء ومتاجر أكثر في سوق واحد.</p></div><a className="gh-cta-button" href="/suppliers">انضم إلى شبكة زهاب <ArrowLeft size={16}/></a></section>
    <footer className="gh-footer"><a className="gh-brand" href="#"><Image src="/zehab-logo.png" alt="" width={34} height={22} className="gh-brand-logo" unoptimized/><span><b>زهاب</b><small>ZEHAB MARKET</small></span></a><span>سوق قطع غيار السيارات في الإمارات</span><Link href="/how-it-works" style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>كيف تطلب قطعة</Link><Link href="/supplier-guide" style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>دليل الموردين</Link><nav className="gh-footer-links" aria-label="السياسات"><Link href="/terms" style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>الشروط</Link><Link href="/privacy" style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>الخصوصية</Link><Link href="/returns" style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>الإرجاع</Link><Link href="/complaints" style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>الشكاوى</Link></nav><span>© {new Date().getFullYear()} ZEHAB</span></footer>

    {requestUsed && <div className="gh-modal-backdrop" style={requestOpen ? undefined : { display: "none" }} onMouseDown={e=>{if(e.target===e.currentTarget)setRequestOpen(false)}}><section className="gh-modal" role="dialog" aria-modal="true" aria-labelledby="request-title"><button className="gh-modal-close" onClick={()=>setRequestOpen(false)} aria-label="إغلاق" style={{ width: 44, height: 44 }}><X/></button><span className="gh-eyebrow">طلب قطعة خاصة</span><h2 id="request-title">ايش تحتاج لسيارتك؟</h2><p className="gh-modal-lead">اختر سيارتك، اكتب القطعة، وأضف صورة إن وجدت.</p><RequestForm prefill={prefill} onSent={(id)=>router.push(`/requests/${id}`)}/></section></div>}
  </main>;
}
