"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { createClient } from "@/lib/supabase/client";
import { adminActions, adminStatusErrorMessage, type AdminStatus } from "@/lib/admin-requests";
import { priceLabel, requestStatusLabel, vehicleLabel, type RequestStatus } from "@/lib/requests";
import { CustomerPage, LoadError, linkStyle } from "@/components/garage/customer-page";

type Row = {
  id: string;
  part_name: string;
  vehicle_make: string;
  vehicle_model: string;
  vehicle_year: number | null;
  contact_phone: string;
  notes: string | null;
  status: RequestStatus;
  created_at: string;
  part_request_replies: { id: string; price: number | null; currency_code: string; status: string }[];
};

const actionLabel: Record<AdminStatus, string> = { fulfilled: "تم التنفيذ", cancelled: "إلغاء الطلب" };
const replyLabel: Record<string, string> = { sent: "بانتظار العميل", chosen: "مختار", declined: "لم يُختر", withdrawn: "مسحوب" };
const fullButton = { minHeight: 44, marginTop: 8, width: "100%" } as const;
const quietButton = { ...fullButton, background: "white", color: "var(--green)", border: "1px solid var(--line)" } as const;

async function loadRequests(): Promise<Row[]> {
  const { data, error } = await createClient()
    .from("marketplace_part_requests")
    .select("id,part_name,vehicle_make,vehicle_model,vehicle_year,contact_phone,notes,status,created_at,part_request_replies(id,price,currency_code,status)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as unknown as Row[];
}

function RequestCard({ row, onDone }: { row: Row; onDone: (message: string) => Promise<void> }) {
  const [confirming, setConfirming] = useState<AdminStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  async function apply(status: AdminStatus) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    let message = "";
    try {
      const { error } = await createClient().rpc("admin_set_request_status", { p_request_id: row.id, p_status: status });
      if (error) message = adminStatusErrorMessage(error.code);
    } catch {
      message = adminStatusErrorMessage(undefined);
    }
    await onDone(message);
    running.current = false;
    setBusy(false);
    setConfirming(null);
  }

  return (
    <article className="supplier-form-card" style={{ margin: "12px 0" }}>
      <h2>{row.part_name}</h2>
      <p>{vehicleLabel({ make: row.vehicle_make, model: row.vehicle_model, year: row.vehicle_year })}</p>
      <p>الحالة: <b>{requestStatusLabel[row.status] ?? row.status}</b></p>
      <p>هاتف العميل: <b dir="ltr">{row.contact_phone}</b></p>
      {row.notes && <p>{row.notes}</p>}
      <p>العروض: {row.part_request_replies.length === 0 ? "لا يوجد" : row.part_request_replies.map((r) => `${priceLabel(r.price, r.currency_code)} (${replyLabel[r.status] ?? r.status})`).join("، ")}</p>
      <small>تاريخ الطلب: {new Date(row.created_at).toLocaleString("ar-AE")}</small>
      {!confirming && adminActions(row.status).map((status) => (
        <button key={status} type="button" className="supplier-submit" onClick={() => setConfirming(status)} style={status === "cancelled" ? quietButton : fullButton}>{actionLabel[status]}</button>
      ))}
      {confirming && (
        <div role="group" aria-label="تأكيد تغيير الحالة">
          <div className="supplier-message">«{actionLabel[confirming]}» إجراء نهائي لا يمكن التراجع عنه.</div>
          <button type="button" className="supplier-submit" disabled={busy} onClick={() => void apply(confirming)} style={fullButton}>{busy ? "جارٍ الحفظ…" : "تأكيد"}</button>
          <button type="button" className="supplier-submit" disabled={busy} onClick={() => setConfirming(null)} style={quietButton}>رجوع</button>
        </div>
      )}
    </article>
  );
}

function AllRequests() {
  const requests = useSWR("admin-requests", loadRequests);
  const [message, setMessage] = useState("");
  const { data } = requests;
  const failed = <LoadError text="تعذر تحميل الطلبات. تحقق من صلاحيات الإدارة والاتصال." onRetry={() => void requests.mutate()} />;
  if (!data) return requests.error ? failed : <p>جارٍ التحميل…</p>;

  async function done(text: string) {
    setMessage(text);
    await requests.mutate().catch(() => undefined);
  }

  return (
    <>
      {requests.error && failed}
      {message && <div className="supplier-message" role="alert">{message}</div>}
      {data.length === 0 ? <p>لا توجد طلبات بعد.</p> : data.map((row) => <RequestCard key={row.id} row={row} onDone={done} />)}
    </>
  );
}

export function RequestAdmin() {
  return (
    <CustomerPage title="إدارة طلبات القطع">
      {(customer) =>
        customer.isAdmin ? (
          <>
            <Link href="/admin/suppliers" style={linkStyle}>طلبات انضمام الموردين</Link>
            <AllRequests key={customer.id} />
          </>
        ) : (
          <div className="supplier-message">هذه الصفحة مخصصة لإدارة غياري.</div>
        )
      }
    </CustomerPage>
  );
}
