"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import useSWR from "swr";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { SiteLogo } from "@/components/garage/site-logo";
import {
  availabilityLabel,
  priceLabel,
  requestStatusLabel,
  validateReply,
  type Availability,
  type RequestStatus,
} from "@/lib/requests";
import { authUserId, contactResult, replyInsertErrorMessage, withdrawErrorMessage } from "@/lib/supplier-inbox";
import type { RequestPhotos } from "@/lib/request-photo";
import { PhotoStrip, PhotosUnavailable, useRequestPhotos } from "@/components/garage/request-photos";

type RequestRow = {
  id: string;
  part_name: string;
  vehicle_make: string | null;
  vehicle_model: string | null;
  vehicle_year: number | null;
  service_area: string | null;
  fulfillment_type: string | null;
  notes: string | null;
  status: RequestStatus;
  created_at: string;
};
type WonRow = RequestRow & { reply_id: string };
type ReplyRow = {
  id: string;
  request_id: string;
  price: number | null;
  currency_code: string;
  availability_status: Availability;
  lead_time_hours: number | null;
  note: string | null;
  status: "sent" | "chosen" | "declined" | "withdrawn";
};
type InboxData =
  | { state: "not_approved" }
  | { state: "approved"; open: RequestRow[]; won: WonRow[]; replies: ReplyRow[] };

const replyStatusLabel: Record<ReplyRow["status"], string> = {
  sent: "تم الإرسال",
  chosen: "تم اختيارك",
  declined: "لم يتم اختيارك",
  withdrawn: "تم سحب العرض",
};

const requestColumns = "id,part_name,vehicle_make,vehicle_model,vehicle_year,service_area,fulfillment_type,notes,status,created_at";

async function loadUserId(): Promise<string | null> {
  const { data, error } = await createClient().auth.getUser();
  return authUserId(data.user?.id, error);
}

async function loadInbox([, userId]: readonly [string, string]): Promise<InboxData> {
  const supabase = createClient();
  const { data: app, error: appError } = await supabase
    .from("supplier_applications")
    .select("status")
    .eq("user_id", userId)
    .eq("status", "approved")
    .maybeSingle();
  if (appError) throw appError;
  if (!app) return { state: "not_approved" };
  const [open, won, replies] = await Promise.all([
    supabase.from("supplier_open_requests").select(requestColumns).order("created_at", { ascending: false }),
    supabase.from("supplier_won_requests").select(`${requestColumns},reply_id`).order("created_at", { ascending: false }),
    supabase
      .from("part_request_replies")
      .select("id,request_id,price,currency_code,availability_status,lead_time_hours,note,status")
      .eq("supplier_user_id", userId),
  ]);
  if (open.error) throw open.error;
  if (won.error) throw won.error;
  if (replies.error) throw replies.error;
  return {
    state: "approved",
    open: (open.data ?? []) as unknown as RequestRow[],
    won: (won.data ?? []) as unknown as WonRow[],
    replies: (replies.data ?? []) as unknown as ReplyRow[],
  };
}

function vehicleText(r: RequestRow) {
  return [r.vehicle_make, r.vehicle_model, r.vehicle_year].filter(Boolean).join(" ") || "المركبة غير محددة";
}

function RequestSummary({ r, photos }: { r: RequestRow; photos: RequestPhotos }) {
  return (
    <div>
      <h3>{r.part_name}</h3>
      <p>{vehicleText(r)}{r.service_area ? ` · ${r.service_area}` : ""}</p>
      {r.notes && <p>{r.notes}</p>}
      <PhotoStrip photos={photos} requestId={r.id} partName={r.part_name} />
      <small>الحالة: {requestStatusLabel[r.status] ?? r.status}</small>
    </div>
  );
}

function ReplyForm({ requestId, onDone, onDuplicate }: { requestId: string; onDone: () => void; onDuplicate: (message: string) => void }) {
  const [price, setPrice] = useState("");
  const [availability, setAvailability] = useState<Availability>("unknown");
  const [lead, setLead] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const checked = validateReply({ price, leadTimeHours: lead, note });
    if (!checked.ok) { setMessage(checked.error); return; }
    setBusy(true);
    const supabase = createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { setBusy(false); setMessage("سجّل الدخول أولاً"); return; }
    const { error } = await supabase.from("part_request_replies").insert({
      request_id: requestId,
      supplier_user_id: auth.user.id,
      price: checked.value.price,
      availability_status: availability,
      lead_time_hours: checked.value.leadTimeHours,
      note: checked.value.note || null,
    });
    setBusy(false);
    if (error) {
      // The duplicate message goes to the parent: this form is replaced by the existing reply.
      if (error.code === "23505") onDuplicate(replyInsertErrorMessage(error.code));
      else setMessage(replyInsertErrorMessage(error.code));
      return;
    }
    onDone();
  }

  return (
    <form className="supplier-form" onSubmit={submit}>
      <label>السعر بالدرهم (اختياري)
        <input inputMode="decimal" dir="ltr" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="اتركه فارغاً إن لم تحدد سعراً" style={{ minHeight: 44 }} />
      </label>
      <label>التوفر
        <select value={availability} onChange={(e) => setAvailability(e.target.value as Availability)} style={{ minHeight: 44 }}>
          {(Object.keys(availabilityLabel) as Availability[]).map((k) => <option key={k} value={k}>{availabilityLabel[k]}</option>)}
        </select>
      </label>
      <label>مدة التجهيز بالساعات (اختياري)
        <input inputMode="numeric" dir="ltr" value={lead} onChange={(e) => setLead(e.target.value)} style={{ minHeight: 44 }} />
      </label>
      <label className="supplier-full">ملاحظة (اختياري)
        <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
      </label>
      {message && <div className="supplier-message supplier-full" role="alert">{message}</div>}
      <button className="supplier-submit" disabled={busy} style={{ minHeight: 44 }}>{busy ? "جارٍ الإرسال…" : "إرسال العرض"}</button>
    </form>
  );
}

function WonCard({ r, photos }: { r: WonRow; photos: RequestPhotos }) {
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function reveal() {
    setBusy(true); setMessage("");
    const { data, error } = await createClient().rpc("request_contact", { p_request_id: r.id });
    setBusy(false);
    const result = contactResult(typeof data === "string" ? data : null, Boolean(error));
    if (result.ok) setPhone(result.phone); else setMessage(result.message);
  }

  return (
    <article className="supplier-form-card" style={{ margin: "12px 0" }}>
      <RequestSummary r={r} photos={photos} />
      {r.status === "cancelled"
        ? <p role="status">أُلغي هذا الطلب، ولم يعد رقم العميل متاحاً.</p>
        : phone
        ? <p>رقم العميل: <b dir="ltr">{phone}</b></p>
        : <button className="supplier-submit" onClick={reveal} disabled={busy} style={{ minHeight: 44 }}>{busy ? "جارٍ الجلب…" : "عرض رقم العميل"}</button>}
      {message && <div className="supplier-message" role="alert">{message}</div>}
    </article>
  );
}

function WithdrawReply({ replyId, onResult }: { replyId: string; onResult: (message: string | null) => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function withdraw() {
    setBusy(true);
    const { data, error } = await createClient().from("part_request_replies").update({ status: "withdrawn" }).eq("id", replyId).select("id");
    await onResult(withdrawErrorMessage(data?.length ?? 0, Boolean(error)));
    setBusy(false);
    setConfirming(false);
  }

  if (!confirming) {
    return <button type="button" className="supplier-submit" onClick={() => setConfirming(true)} style={{ minHeight: 44, marginTop: 8, width: "100%" }}>سحب العرض</button>;
  }
  return (
    <div role="group" aria-label="تأكيد سحب العرض">
      <div className="supplier-message">سحب العرض نهائي: لا يمكن التراجع عنه، ولن تتمكن من إرسال عرض جديد لهذا الطلب.</div>
      <button type="button" className="supplier-submit" onClick={withdraw} disabled={busy} style={{ minHeight: 44, width: "100%" }}>{busy ? "جارٍ السحب…" : "تأكيد سحب العرض"}</button>
      <button type="button" className="supplier-submit" onClick={() => setConfirming(false)} disabled={busy} style={{ minHeight: 44, marginTop: 8, width: "100%", background: "white", color: "var(--green)", border: "1px solid var(--line)" }}>إلغاء</button>
    </div>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="supplier-message" role="alert">
      تعذر تحميل الطلبات. تحقق من الاتصال وحاول مجدداً.
      <button type="button" className="supplier-submit" onClick={onRetry} style={{ minHeight: 44, marginTop: 8, width: "100%" }}>إعادة المحاولة</button>
    </div>
  );
}

export function SupplierInbox() {
  const auth = useSWR("supplier-auth", loadUserId);
  const userId = auth.data;
  const inbox = useSWR(userId ? (["supplier-inbox", userId] as const) : null, loadInbox);
  const { data } = inbox;
  const photoIds = data?.state === "approved" ? [...data.won.map((r) => r.id), ...data.open.map((r) => r.id)] : [];
  const photos = useRequestPhotos(userId ?? "", photoIds);
  const [openForm, setOpenForm] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ requestId: string; text: string } | null>(null);
  const mutateAuth = auth.mutate;

  // Follow sign-in/out and account switches so the inbox key always matches the current user.
  useEffect(() => {
    const { data: listener } = createClient().auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
      void mutateAuth(session?.user.id ?? null, { revalidate: false });
    });
    return () => listener.subscription.unsubscribe();
  }, [mutateAuth]);

  function retry() {
    void auth.mutate();
    void inbox.mutate();
  }

  // Cached data wins over errors: a failed revalidation must not unmount open forms.
  const failed = Boolean(auth.error || inbox.error);
  let body;
  if (userId === null) body = <div className="supplier-message">سجّل الدخول أولاً</div>;
  else if (!data) body = failed ? <LoadError onRetry={retry} /> : <p>جارٍ التحميل…</p>;
  else if (data.state === "not_approved") body = <div className="supplier-message">حسابك غير معتمد كمورد بعد. <Link href="/suppliers" style={{ display: "inline-block", minHeight: 44, lineHeight: "44px" }}>قدّم طلب الانضمام</Link></div>;
  else {
    const mine = new Map(data.replies.map((x) => [x.request_id, x]));
    body = (
      <>
        {notice && !data.open.some((r) => r.id === notice.requestId) && <div className="supplier-message" role="alert">{notice.text}</div>}
        <PhotosUnavailable photos={photos} />
        <section aria-labelledby="won-h">
          <h2 id="won-h">طلبات فزتَ بها</h2>
          {data.won.length === 0 ? <p>لا توجد طلبات اختارك فيها العميل بعد.</p> : data.won.map((r) => <WonCard key={r.id} r={r} photos={photos} />)}
        </section>
        <section aria-labelledby="open-h">
          <h2 id="open-h">طلبات مفتوحة</h2>
          {data.open.length === 0 ? <p>لا توجد طلبات مفتوحة حالياً.</p> : data.open.map((r) => {
            const reply = mine.get(r.id);
            return (
              <article key={r.id} className="supplier-form-card" style={{ margin: "12px 0" }}>
                <RequestSummary r={r} photos={photos} />
                {notice?.requestId === r.id && <div className="supplier-message" role="alert">{notice.text}</div>}
                {reply ? (
                  <div>
                    <p>عرضك: {priceLabel(reply.price, reply.currency_code)} · {availabilityLabel[reply.availability_status] ?? reply.availability_status}{reply.lead_time_hours !== null ? ` · ${reply.lead_time_hours} ساعة` : ""}</p>
                    <small>{replyStatusLabel[reply.status]}</small>
                    {reply.status === "sent" && (
                      <WithdrawReply
                        replyId={reply.id}
                        onResult={async (text) => {
                          setNotice(text ? { requestId: r.id, text } : null);
                          await inbox.mutate();
                        }}
                      />
                    )}
                  </div>
                ) : openForm === r.id ? (
                  <ReplyForm
                    requestId={r.id}
                    onDone={() => { setOpenForm(null); void inbox.mutate(); }}
                    onDuplicate={(text) => { setNotice({ requestId: r.id, text }); setOpenForm(null); void inbox.mutate(); }}
                  />
                ) : (
                  <button className="supplier-submit" onClick={() => { setNotice(null); setOpenForm(r.id); }} style={{ minHeight: 44 }}>إرسال عرض</button>
                )}
              </article>
            );
          })}
        </section>
      </>
    );
  }

  return (
    <main className="supplier-page" dir="rtl">
      <header className="supplier-header"><Link href="/" className="supplier-brand" style={{ minHeight: 44, fontSize: 21, gap: 9, color: "var(--ink)" }}><SiteLogo /></Link></header>
      <h1>طلبات القطع</h1>
      {data && failed && <LoadError onRetry={retry} />}
      {body}
    </main>
  );
}
