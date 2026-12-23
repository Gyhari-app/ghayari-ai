"use client";

import Link from "next/link";
import useSWR from "swr";
import { createClient } from "@/lib/supabase/client";
import type { Health } from "@/lib/health";
import { AdminNav } from "@/components/garage/admin-nav";
import { CustomerPage, LoadError, linkStyle } from "@/components/garage/customer-page";

type Counts = { open: number; withOffers: number; chosen: number; waitingSuppliers: number; approvedSuppliers: number };

async function loadCounts(): Promise<Counts> {
  const db = createClient();
  const requests = (status: string) => db.from("marketplace_part_requests").select("id", { count: "exact", head: true }).eq("status", status);
  const suppliers = (statuses: string[]) => db.from("supplier_applications").select("id", { count: "exact", head: true }).in("status", statuses);
  const results = await Promise.all([requests("open"), requests("offers_received"), requests("supplier_chosen"), suppliers(["pending", "under_review"]), suppliers(["approved"])]);
  const [open, withOffers, chosen, waitingSuppliers, approvedSuppliers] = results.map(({ count, error }) => {
    if (error || count === null) throw error ?? new Error("missing count");
    return count;
  });
  return { open, withOffers, chosen, waitingSuppliers, approvedSuppliers };
}

async function loadHealth(): Promise<Health> {
  // A 503 still carries the result, so read the body whatever the status.
  return (await (await fetch("/api/health", { cache: "no-store" })).json()) as Health;
}

function Status() {
  const counts = useSWR("admin-counts", loadCounts, { refreshInterval: 60_000 });
  const health = useSWR("admin-health", loadHealth, { refreshInterval: 60_000 });
  const data = counts.data;
  const rows: [string, number, string][] = data ? [
    ["طلبات تنتظر عروضاً", data.open, "/admin/requests"],
    ["طلبات وصلتها عروض", data.withOffers, "/admin/requests"],
    ["طلبات اختير موردها وتنتظر الإنهاء", data.chosen, "/admin/requests"],
    ["موردون ينتظرون المراجعة", data.waitingSuppliers, "/admin/suppliers"],
    ["موردون معتمدون", data.approvedSuppliers, "/admin/suppliers"],
  ] : [];
  return (
    <>
      <section className="supplier-form-card" style={{ margin: "12px 0" }}>
        <h2>الموقع وقاعدة البيانات</h2>
        <p role="status">{health.error ? "تعذر الفحص. تحقق من الاتصال." : !health.data ? "جارٍ الفحص…" : health.data.ok ? "يعملان." : health.data.checks.config ? "قاعدة البيانات لا ترد." : "إعدادات Supabase ناقصة في الخادم."}</p>
      </section>
      <section className="supplier-form-card" style={{ margin: "12px 0" }}>
        <h2>ما يحتاج إلى متابعة</h2>
        {counts.error && <LoadError text="تعذر تحميل الأعداد." onRetry={() => void counts.mutate()} />}
        {!data && !counts.error && <p>جارٍ التحميل…</p>}
        {rows.map(([label, count, href]) => <p key={label}><Link href={href} style={linkStyle}>{label}: {count}</Link></p>)}
        {data?.approvedSuppliers === 0 && <div className="supplier-message">لا يوجد مورد معتمد بعد، فلن يرد أحد على الطلبات.</div>}
      </section>
    </>
  );
}

export function AdminHome() {
  return (
    <CustomerPage title="حالة التشغيل">
      {(customer) => customer.isAdmin
        ? <><AdminNav /><Status key={customer.id} /></>
        : <div className="supplier-message">هذه الصفحة مخصصة لإدارة زهاب.</div>}
    </CustomerPage>
  );
}
