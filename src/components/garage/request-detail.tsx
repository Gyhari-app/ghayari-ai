"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { createClient } from "@/lib/supabase/client";
import {
  availabilityLabel,
  fitmentLabel,
  priceLabel,
  requestStatusLabel,
  vehicleLabel,
  type Availability,
  type RequestStatus,
} from "@/lib/requests";
import {
  canChoose,
  chooseErrorMessage,
  isUuid,
  leadTimeLabel,
  offeredReplies,
  timelineView,
  type ReplyStatus,
} from "@/lib/request-detail";
import { CustomerPage, LoadError, linkStyle } from "@/components/garage/customer-page";
import { PhotoStrip, PhotosUnavailable, useRequestPhotos } from "@/components/garage/request-photos";

type RequestRow = {
  id: string;
  part_name: string;
  vehicle_make: string;
  vehicle_model: string;
  vehicle_year: number | null;
  notes: string | null;
  status: RequestStatus;
};
type ReplyRow = {
  id: string;
  price: number | null;
  currency_code: string;
  availability_status: Availability;
  lead_time_hours: number | null;
  note: string | null;
  status: ReplyStatus;
};
/** null: no such request, or it belongs to someone else. */
type Detail = { request: RequestRow; replies: ReplyRow[] } | null;

async function loadDetail([, userId, requestId]: readonly [string, string, string]): Promise<Detail> {
  if (!isUuid(requestId)) return null;
  const supabase = createClient();
  const { data: request, error } = await supabase
    .from("marketplace_part_requests")
    .select("id,part_name,vehicle_make,vehicle_model,vehicle_year,notes,status")
    .eq("id", requestId)
    // RLS also lets admins read every request; this page is only ever the caller's own.
    .eq("customer_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!request) return null;
  const replies = await supabase
    .from("part_request_replies")
    .select("id,price,currency_code,availability_status,lead_time_hours,note,status")
    .eq("request_id", requestId)
    .order("created_at", { ascending: true });
  if (replies.error) throw replies.error;
  return { request: request as RequestRow, replies: (replies.data ?? []) as ReplyRow[] };
}

const replyStatusText: Partial<Record<ReplyStatus, string>> = {
  chosen: "العرض الذي اخترته",
  declined: "لم يتم اختياره",
};

const stepStyle = { padding: "10px 12px", borderRadius: 9, border: "1px solid var(--line)", minHeight: 44 } as const;

function Timeline({ status }: { status: RequestStatus }) {
  const view = timelineView(status);
  if (view.kind === "off") return <p role="status">حالة الطلب: <b>{view.label}</b></p>;
  return (
    <ol aria-label="مراحل الطلب" style={{ listStyle: "none", padding: 0, display: "grid", gap: 8, maxWidth: 760 }}>
      {view.steps.map((step) => (
        <li
          key={step.status}
          aria-current={step.state === "current" ? "step" : undefined}
          style={{
            ...stepStyle,
            background: step.state === "current" ? "var(--green)" : step.state === "done" ? "var(--green2)" : "var(--surface)",
            color: step.state === "current" ? "white" : "var(--ink)",
            fontWeight: step.state === "current" ? 700 : 400,
          }}
        >
          {step.state === "done" && <span aria-hidden="true">✓ </span>}
          {step.label}
        </li>
      ))}
    </ol>
  );
}

function ReplyCard({ reply, choosable, confirming, busy, onAsk, onCancel, onConfirm }: {
  reply: ReplyRow;
  choosable: boolean;
  confirming: boolean;
  busy: boolean;
  onAsk: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <article className="supplier-form-card" style={{ margin: "12px 0" }}>
      <h3>مورد معتمد</h3>
      <p><b>{priceLabel(reply.price, reply.currency_code)}</b></p>
      <p>التوفر: {availabilityLabel[reply.availability_status] ?? reply.availability_status}</p>
      <p>مدة التجهيز: {leadTimeLabel(reply.lead_time_hours)}</p>
      <p>المطابقة: {fitmentLabel(null)}</p>
      {reply.note && <p>ملاحظة المورد: {reply.note}</p>}
      {replyStatusText[reply.status] && <small>{replyStatusText[reply.status]}</small>}
      {choosable && !confirming && (
        <button type="button" className="supplier-submit" onClick={onAsk} disabled={busy} style={{ minHeight: 44, width: "100%" }}>اختر هذا العرض</button>
      )}
      {choosable && confirming && (
        <div role="group" aria-label="تأكيد اختيار العرض">
          <div className="supplier-message">الاختيار نهائي: لا يمكن تغيير المورد بعده، وسيتمكن هذا المورد من رؤية رقم هاتفك.</div>
          <button type="button" className="supplier-submit" onClick={onConfirm} disabled={busy} style={{ minHeight: 44, width: "100%" }}>{busy ? "جارٍ الاختيار…" : "تأكيد الاختيار"}</button>
          <button type="button" className="supplier-submit" onClick={onCancel} disabled={busy} style={{ minHeight: 44, marginTop: 8, width: "100%", background: "white", color: "var(--green)", border: "1px solid var(--line)" }}>إلغاء</button>
        </div>
      )}
    </article>
  );
}

function CustomerDetail({ userId, requestId }: { userId: string; requestId: string }) {
  const detail = useSWR(["customer-request", userId, requestId] as const, loadDetail);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const choosing = useRef(false);
  // Only once the request is known to be the caller's own (RLS enforces it too).
  const photos = useRequestPhotos(userId, detail.data ? [detail.data.request.id] : []);

  async function choose(replyId: string) {
    if (choosing.current) return;
    choosing.current = true;
    setBusy(true);
    setMessage("");
    try {
      const { error } = await createClient().rpc("choose_reply", { p_reply_id: replyId });
      if (error) setMessage(chooseErrorMessage(error.code));
      // Refresh either way: after an error the request has usually changed underneath us.
      await detail.mutate();
    } catch {
      setMessage(chooseErrorMessage(undefined));
    } finally {
      choosing.current = false;
      setBusy(false);
      setConfirmingId(null);
    }
  }

  const { data } = detail;
  const retry = () => void detail.mutate();
  const loadFailed = <LoadError text="تعذر تحميل الطلب. تحقق من الاتصال وحاول مجدداً." onRetry={retry} />;
  // Cached data wins over errors so a failed revalidation never hides the replies.
  if (data === undefined) return detail.error ? loadFailed : <p>جارٍ التحميل…</p>;
  if (data === null) {
    return <div className="supplier-message">لم نجد هذا الطلب. قد يكون الرابط غير صحيح أو أن الطلب لا يخص حسابك.</div>;
  }

  const { request } = data;
  const replies = offeredReplies(data.replies);
  return (
    <>
      {detail.error && loadFailed}
      <h2>{request.part_name}</h2>
      <p>{vehicleLabel({ make: request.vehicle_make, model: request.vehicle_model, year: request.vehicle_year })}</p>
      {request.notes && <p>{request.notes}</p>}
      <PhotoStrip photos={photos} requestId={request.id} partName={request.part_name} />
      <PhotosUnavailable photos={photos} />
      <p><small>الحالة: {requestStatusLabel[request.status] ?? request.status}</small></p>
      <Timeline status={request.status} />
      <section aria-labelledby="replies-h">
        <h2 id="replies-h">العروض</h2>
        {message && <div className="supplier-message" role="alert">{message}</div>}
        {replies.length === 0 ? <p>لا توجد عروض بعد</p> : replies.map((reply) => (
          <ReplyCard
            key={reply.id}
            reply={reply}
            choosable={canChoose(request.status, reply.status)}
            confirming={confirmingId === reply.id}
            busy={busy}
            onAsk={() => { setMessage(""); setConfirmingId(reply.id); }}
            onCancel={() => setConfirmingId(null)}
            onConfirm={() => void choose(reply.id)}
          />
        ))}
      </section>
    </>
  );
}

export function RequestDetail({ id }: { id: string }) {
  return (
    <CustomerPage title="متابعة الطلب">
      {(customer) => (
        <>
          <Link href="/requests" style={linkStyle}>كل طلباتي</Link>
          <CustomerDetail key={`${customer.id}:${id}`} userId={customer.id} requestId={id} />
        </>
      )}
    </CustomerPage>
  );
}
