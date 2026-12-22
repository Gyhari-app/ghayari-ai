"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import Image from "next/image";
import { ArrowLeft, Building2, CheckCircle2, ShieldCheck } from "lucide-react";

const initial = { business_name: "", contact_name: "", email: "", phone: "", emirate: "Abu Dhabi", trade_license_number: "", business_type: "spare_parts_shop", brands: "", notes: "" };

export function SupplierApplication() {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const router = useRouter();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage(""); setSuccess(false);
    const supabase = createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { setMessage("سجّل الدخول أولاً ثم أرسل طلب الانضمام."); setBusy(false); return; }
    const { error } = await supabase.from("supplier_applications").insert({
      user_id: auth.user.id,
      business_name: form.business_name.trim(),
      contact_name: form.contact_name.trim(),
      email: form.email.trim() || auth.user.email || "",
      phone: form.phone.trim(),
      emirate: form.emirate,
      trade_license_number: form.trade_license_number.trim() || null,
      business_type: form.business_type,
      brands: form.brands.split(",").map(x => x.trim()).filter(Boolean),
      notes: form.notes.trim() || null
    });
    setBusy(false);
    if (error) setMessage(error.code === "23505" ? "يوجد طلب سابق بهذا الحساب." : "تعذر إرسال الطلب. تحقق من البيانات وحاول مجدداً.");
    else { setSuccess(true); setMessage("تم استلام طلبك. سيقوم فريق زهاب بمراجعته والتواصل معك."); }
  }

  return <main className="supplier-page" dir="rtl">
    <header className="supplier-header"><Link href="/" className="supplier-brand"><Image src="/zehab-logo.png" alt="شعار زهاب" width={38} height={24} unoptimized/><b>زهاب</b></Link><Link href="/">العودة إلى السوق <ArrowLeft size={15}/></Link></header>
    <section className="supplier-hero"><span className="supplier-kicker"><Building2 size={15}/> بوابة الموردين والمتاجر</span><h1>خلّ تجارتك أقرب<br/><em>لعملاء أكثر.</em></h1><p>قدّم طلب الانضمام إلى شبكة زهاب. نراجع بيانات نشاطك قبل تفعيل حساب المورد لحماية المشترين والبائعين.</p><div className="supplier-benefits"><span><CheckCircle2/> الوصول إلى عملاء السوق</span><span><CheckCircle2/> إدارة عروضك ومخزونك</span><span><ShieldCheck/> توثيق ومراجعة الحساب</span></div></section>
    <section className="supplier-form-card"><div className="supplier-form-heading"><span>ابدأ طلب الانضمام</span><h2>بيانات نشاطك التجاري</h2><p>املأ البيانات الأساسية، وستبقى حالة الطلب قيد المراجعة حتى موافقة فريق زهاب.</p></div>
      {message && <div className={success?"supplier-success":"supplier-message"}>{message}</div>}
      {success ? <div className="supplier-complete"><CheckCircle2 size={38}/><h3>وصلنا طلبك</h3><p>شكراً لاهتمامك بالانضمام إلى زهاب.</p><button onClick={()=>router.push("/")}>العودة للسوق</button></div> :
      <form className="supplier-form" onSubmit={submit}>
        <label>اسم المتجر أو الشركة<input required minLength={2} maxLength={160} value={form.business_name} onChange={e=>setForm({...form,business_name:e.target.value})} placeholder="اسم النشاط التجاري"/></label>
        <label>اسم الشخص المسؤول<input required value={form.contact_name} onChange={e=>setForm({...form,contact_name:e.target.value})} placeholder="الاسم الكامل"/></label>
        <label>البريد الإلكتروني<input required type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="business@example.com" dir="ltr"/></label>
        <label>رقم الهاتف<input required type="tel" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} placeholder="+971" dir="ltr"/></label>
        <label>الإمارة<select value={form.emirate} onChange={e=>setForm({...form,emirate:e.target.value})}>{["Abu Dhabi","Dubai","Sharjah","Ajman","Umm Al Quwain","Ras Al Khaimah","Fujairah"].map(x=><option key={x} value={x}>{x}</option>)}</select></label>
        <label>نوع النشاط<select value={form.business_type} onChange={e=>setForm({...form,business_type:e.target.value})}><option value="spare_parts_shop">متجر قطع غيار</option><option value="distributor">موزع</option><option value="wholesaler">تاجر جملة</option><option value="importer">مستورد</option><option value="manufacturer">مصنّع</option></select></label>
        <label>رقم الرخصة التجارية (اختياري)<input value={form.trade_license_number} onChange={e=>setForm({...form,trade_license_number:e.target.value})} placeholder="رقم الرخصة"/></label>
        <label>الماركات التي توفرها<input value={form.brands} onChange={e=>setForm({...form,brands:e.target.value})} placeholder="Toyota, Nissan, BMW"/></label>
        <label className="supplier-full">معلومات إضافية<textarea rows={4} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} placeholder="مناطق التغطية، أنواع القطع، نبذة عن نشاطك…"/></label>
        <button className="supplier-submit" disabled={busy}>{busy?"جارٍ إرسال الطلب…":"إرسال طلب الانضمام"} <ArrowLeft size={16}/></button>
      </form>}
      <small className="supplier-privacy"><ShieldCheck size={14}/> بياناتك تستخدم لمراجعة طلب الانضمام فقط.</small>
    </section>
    <footer className="supplier-footer"><Link href="/supplier-guide" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, fontWeight: 700, textDecoration: "underline" }}>دليل الموردين</Link><div>ZEHAB · سوق قطع غيار السيارات في الإمارات</div></footer>
  </main>;
}
