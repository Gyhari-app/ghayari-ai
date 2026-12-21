"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import useSWR from "swr";
import { createClient } from "@/lib/supabase/client";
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
  const [request, setRequest] = useState({ make: "", model: "", year: "", part: "", phone: "", notes: "" });
  const [requestMessage, setRequestMessage] = useState("");
  const [requestBusy, setRequestBusy] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);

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

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const part = params.get("request");
    const mpn = params.get("mpn")?.slice(0, 100);
    if (!part) return;
    const timer = window.setTimeout(async () => {
      const { data } = await supabase.auth.getUser();
      setRequest((current) => ({ ...current, part: part.slice(0, 200), notes: mpn ? `رقم القطعة: ${mpn}` : current.notes }));
      setUserEmail(data.user?.email ?? null);
      setRequestOpen(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function openRequest() {
    const { data } = await supabase.auth.getUser();
    setUserEmail(data.user?.email ?? null);
    setRequestMessage(data.user ? "" : "سجّل الدخول أولاً حتى نربط طلب القطعة بحسابك.");
    setRequestOpen(true);
  }

  async function submitRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRequestBusy(true);
    setRequestMessage("");
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      setRequestMessage("يلزم تسجيل الدخول قبل إرسال الطلب.");
      setRequestBusy(false);
      return;
    }
    const { error: insertError } = await supabase.from("marketplace_part_requests").insert({
      customer_id: auth.user.id,
      vehicle_make: request.make.trim(),
      vehicle_model: request.model.trim(),
      vehicle_year: request.year ? Number(request.year) : null,
      part_name: request.part.trim(),
      contact_phone: request.phone.trim(),
      notes: request.notes.trim() || null,
      service_area: "abu_dhabi",
      fulfillment_type: "delivery"
    });
    setRequestBusy(false);
    if (insertError) setRequestMessage("تعذر إرسال الطلب. تأكد من بيانات حسابك وحاول مرة أخرى.");
    else {
      setRequestMessage("وصل طلبك بنجاح. سيتواصل معك فريق زهاب بعد مراجعته.");
      setRequest({ make: "", model: "", year: "", part: "", phone: "", notes: "" });
    }
  }

  return <main className="gh-page" dir="rtl">
    <div className="gh-topline"><span><MapPin size={13}/> الإمارات العربية المتحدة</span><span>قطع غيار أصلية وبديلة في مكان واحد</span></div>
    <header className="gh-header">
      <a className="gh-brand" href="#" aria-label="زهاب الصفحة الرئيسية"><Image src="/zehab-logo.png" alt="شعار زهاب" width={42} height={27} className="gh-brand-logo" unoptimized/><span><b>زهاب</b><small>ZEHAB MARKET</small></span></a>
      <nav className={mobileMenu ? "gh-nav open" : "gh-nav"}><a href="#catalog" onClick={()=>setMobileMenu(false)}>اكتشف القطع</a><a href="#how" onClick={()=>setMobileMenu(false)}>كيف يعمل زهاب</a><a href="#trust" onClick={()=>setMobileMenu(false)}>لماذا زهاب</a><a href="/suppliers" onClick={()=>setMobileMenu(false)}>للموردين والمتاجر</a></nav>
      <div className="gh-header-actions"><a className="gh-login-link" href="/login">تسجيل الدخول</a><button className="gh-link-button" onClick={openRequest}>اطلب قطعة <ArrowLeft size={15}/></button><button className="gh-menu" aria-label="القائمة" onClick={()=>setMobileMenu(!mobileMenu)}>{mobileMenu ? <X/> : <Menu/>}</button></div>
    </header>

    <section className="gh-hero">
      <div className="gh-hero-copy">
        <div className="gh-kicker"><Sparkles size={14}/> سوق قطع السيارات الذكي في الإمارات</div>
        <h1>قطعتك المناسبة،<br/><em>من أول بحث.</em></h1>
        <p>ابحث عن قطع سيارتك، قارن الخيارات، واطلبها من شبكة متاجر وموردي قطع الغيار في الإمارات.</p>
        <div className="gh-hero-search"><Search size={19}/><input value={query} onChange={e=>{setQuery(e.target.value);setCategory("all");}} placeholder="ابحث باسم القطعة أو رقم OEM أو الماركة…" aria-label="ابحث عن قطع غيار"/><button onClick={()=>document.getElementById("catalog")?.scrollIntoView({behavior:"smooth"})}>ابحث الآن</button></div>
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
    <footer className="gh-footer"><a className="gh-brand" href="#"><Image src="/zehab-logo.png" alt="شعار زهاب" width={34} height={22} className="gh-brand-logo" unoptimized/><span><b>زهاب</b><small>ZEHAB MARKET</small></span></a><nav className="gh-footer-links"><Link href="/terms">الشروط</Link><Link href="/privacy">الخصوصية</Link><Link href="/returns">الإرجاع</Link><Link href="/complaints">الشكاوى</Link></nav><span>© {new Date().getFullYear()} ZEHAB</span></footer>

    {requestOpen && <div className="gh-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setRequestOpen(false)}}><section className="gh-modal" role="dialog" aria-modal="true" aria-labelledby="request-title"><button className="gh-modal-close" onClick={()=>setRequestOpen(false)} aria-label="إغلاق"><X/></button><span className="gh-eyebrow">طلب قطعة خاصة</span><h2 id="request-title">دعنا نبحث عنها لك</h2><p className="gh-modal-lead">أدخل بيانات سيارتك والقطعة المطلوبة، وسنستقبل طلبك في زهاب.</p>{userEmail ? <div className="gh-signed-in">مسجل الدخول: {userEmail}</div> : <div className="gh-login-note">يلزم تسجيل الدخول قبل إرسال الطلب. <a href="/login">تسجيل الدخول أو إنشاء حساب</a></div>}{requestMessage && <div className="gh-form-message">{requestMessage}</div>}<form onSubmit={submitRequest} className="gh-request-form"><label>ماركة السيارة<input required value={request.make} onChange={e=>setRequest({...request,make:e.target.value})} placeholder="تويوتا"/></label><label>الموديل<input required value={request.model} onChange={e=>setRequest({...request,model:e.target.value})} placeholder="لاندكروزر"/></label><label>سنة الصنع<input type="number" min="1950" max="2100" value={request.year} onChange={e=>setRequest({...request,year:e.target.value})} placeholder="2022"/></label><label>القطعة المطلوبة<input required value={request.part} onChange={e=>setRequest({...request,part:e.target.value})} placeholder="مثال: صدام أمامي"/></label><label className="full">رقم الهاتف<input required type="tel" value={request.phone} onChange={e=>setRequest({...request,phone:e.target.value})} placeholder="+971 5x xxx xxxx" dir="ltr"/></label><label className="full">ملاحظات إضافية<textarea value={request.notes} onChange={e=>setRequest({...request,notes:e.target.value})} placeholder="رقم القطعة أو تفاصيل إضافية…"/></label><button className="gh-submit" disabled={requestBusy||!userEmail}>{requestBusy?"جارٍ إرسال الطلب…":"إرسال طلب القطعة"} <ArrowLeft size={16}/></button></form></section></div>}
  </main>;
}
