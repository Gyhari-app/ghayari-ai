"use client";

import Link from "next/link";
import useSWR from "swr";
import { createClient } from "@/lib/supabase/client";
import { requestStatusLabel, vehicleLabel, type RequestStatus } from "@/lib/requests";
import { CustomerPage, LoadError, linkStyle } from "@/components/garage/customer-page";

type Row = {
  id: string;
  part_name: string;
  vehicle_make: string;
  vehicle_model: string;
  vehicle_year: number | null;
  status: RequestStatus;
};

async function loadRequests([, userId]: readonly [string, string]): Promise<Row[]> {
  const { data, error } = await createClient()
    .from("marketplace_part_requests")
    .select("id,part_name,vehicle_make,vehicle_model,vehicle_year,status")
    // RLS also lets admins read every request; this list is only ever the caller's own.
    .eq("customer_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Row[];
}

function RequestList({ userId }: { userId: string }) {
  const requests = useSWR(["customer-requests", userId] as const, loadRequests);
  const { data } = requests;
  const failed = <LoadError text="تعذر تحميل طلباتك. تحقق من الاتصال وحاول مجدداً." onRetry={() => void requests.mutate()} />;
  if (!data) return requests.error ? failed : <p>جارٍ التحميل…</p>;
  return (
    <>
      {requests.error && failed}
      {data.length === 0 ? <p>لا توجد طلبات بعد. <Link href="/" style={linkStyle}>اطلب قطعة</Link></p> : data.map((r) => (
        <Link key={r.id} href={`/requests/${r.id}`} className="supplier-form-card" style={{ display: "block", margin: "12px 0", minHeight: 44 }}>
          <h2>{r.part_name}</h2>
          <p>{vehicleLabel({ make: r.vehicle_make, model: r.vehicle_model, year: r.vehicle_year })}</p>
          <small>الحالة: {requestStatusLabel[r.status] ?? r.status}</small>
        </Link>
      ))}
    </>
  );
}

export function MyRequests() {
  return (
    <CustomerPage title="طلباتي">
      {(customer) => <RequestList key={customer.id} userId={customer.id} />}
    </CustomerPage>
  );
}
