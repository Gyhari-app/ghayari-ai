"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { ShieldCheck, RefreshCw, Check, X, Clock3 } from "lucide-react";

type Application = { id:string; user_id:string; business_name:string; contact_name:string; email:string; phone:string; emirate:string; trade_license_number:string|null; business_type:string; brands:string[]; notes:string|null; status:"pending"|"under_review"|"approved"|"rejected"; created_at:string };
const supabase=createClient();
const labels={pending:"جديد",under_review:"قيد المراجعة",approved:"مقبول",rejected:"مرفوض"};

export function SupplierAdmin() {
 const [rows,setRows]=useState<Application[]>([]);
 const [loading,setLoading]=useState(true);
 const [allowed,setAllowed]=useState(false);
 const [busy,setBusy]=useState<string|null>(null);
 const [message,setMessage]=useState("");
 async function load(){
  setLoading(true);setMessage("");
  const {data:{user}}=await supabase.auth.getUser();
  const adminRole=user?.app_metadata?.role==="admin";
  setAllowed(Boolean(adminRole));
  if(!adminRole){setLoading(false);return;}
  const {data,error}=await supabase.from("supplier_applications").select("*").order("created_at",{ascending:false}).limit(100);
  if(error)setMessage("تعذر تحميل الطلبات. تحقق من صلاحيات الإدارة.");
  else setRows((data??[]) as Application[]);
  setLoading(false);
 }
 useEffect(()=>{const timer=window.setTimeout(()=>{void load();},0);return()=>window.clearTimeout(timer);},[]);
 async function changeStatus(row:Application,status:Application["status"]){
  setBusy(row.id);setMessage("");
  const {data:{user}}=await supabase.auth.getUser();
  const {error}=await supabase.from("supplier_applications").update({status,reviewed_at:new Date().toISOString(),reviewed_by:user?.id}).eq("id",row.id);
  if(error)setMessage("لم يتم تحديث الحالة. تحقق من صلاحية حساب الإدارة.");
  else setRows(current=>current.map(x=>x.id===row.id?{...x,status}:x));
  setBusy(null);
 }
 return <main className="supplier-admin" dir="rtl">
  <header><Link href="/" className="supplier-brand"><span>غ</span><b>غياري</b></Link><button onClick={()=>void load()}><RefreshCw size={15}/> تحديث القائمة</button></header>
  <section className="supplier-admin-heading"><span><ShieldCheck size={15}/> إدارة الموردين</span><h1>طلبات الانضمام</h1><Link href="/admin/requests" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, fontWeight: 700, textDecoration: "underline" }}>إدارة طلبات القطع</Link><p>لا تظهر هذه الصفحة إلا لحساب يحمل دور admin في app_metadata، وتتحقق قاعدة البيانات من الصلاحية أيضاً.</p></section>
  {!allowed&&!loading&&<div className="supplier-admin-denied"><ShieldCheck size={25}/><b>هذه الصفحة مخصصة لإدارة غياري.</b><p>سجّل الدخول بحساب المالك المخوّل.</p><Link href="/login">تسجيل الدخول</Link></div>}
  {message&&<div className="supplier-message">{message}</div>}
  {allowed&&<section className="supplier-admin-list">{loading?<p>جارٍ تحميل الطلبات…</p>:rows.length===0?<div className="supplier-admin-empty"><Clock3/><b>لا توجد طلبات حالياً</b></div>:rows.map(row=><article className="supplier-admin-card" key={row.id}>
   <div className="supplier-admin-card-top"><div><h2>{row.business_name}</h2><span>{row.emirate} · {row.business_type}</span></div><span className={"supplier-status "+row.status}>{labels[row.status]}</span></div>
   <div className="supplier-admin-details"><span>المسؤول: {row.contact_name}</span><span dir="ltr">{row.phone}</span><span dir="ltr">{row.email}</span>{row.trade_license_number&&<span>الرخصة: {row.trade_license_number}</span>}{row.brands?.length>0&&<span>الماركات: {row.brands.join("، ")}</span>}{row.notes&&<p>{row.notes}</p>}</div>
   <small>تاريخ الطلب: {new Date(row.created_at).toLocaleString("ar-AE")}</small>
   <div className="supplier-admin-actions"><button disabled={busy===row.id} onClick={()=>void changeStatus(row,"under_review")}><Clock3 size={14}/> قيد المراجعة</button><button className="approve" disabled={busy===row.id} onClick={()=>void changeStatus(row,"approved")}><Check size={14}/> قبول</button><button className="reject" disabled={busy===row.id} onClick={()=>void changeStatus(row,"rejected")}><X size={14}/> رفض</button></div>
  </article>)}</section>}
 </main>;
}
