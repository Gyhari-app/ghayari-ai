"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { carBlocker, insertOutcome, sentMessage, validatePartRequest, validatePhoto, vehicleLabel } from "@/lib/requests";
import type { RequestPrefill } from "@/lib/request-prefill";
import { attachPhoto, newId, photoPath, type PhotoClient } from "@/lib/request-photo";
import { AiAssist } from "@/components/garage/ai-assist";
import { applyDraft, hasTypedContent } from "@/lib/ai/media";
import { MyCar, useCustomer, useVehicles, type Customer } from "@/components/garage/my-car";

type Props = { onSent: (requestId: string) => void; prefill?: RequestPrefill | null };

const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";
const emptyFields = { partName: "", phone: "", notes: "" };
const linkStyle = { display: "inline-block", minHeight: 44, lineHeight: "44px", fontWeight: 700, textDecoration: "underline" } as const;

export function RequestForm({ onSent, prefill }: Props) {
  const auth = useCustomer();
  const customer = auth.data;
  if (customer === null) {
    return <div className="gh-login-note">سجّل الدخول أولاً حتى نربط طلب القطعة بحسابك. <Link href={prefill ? `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}` : "/login"} style={linkStyle}>تسجيل الدخول أو إنشاء حساب</Link></div>;
  }
  if (!customer) {
    if (!auth.error) return <p>جارٍ التحميل…</p>;
    return (
      <div className="gh-form-message" role="alert">
        تعذر التحقق من حسابك. تحقق من الاتصال وحاول مجدداً.
        <button type="button" className="gh-submit" style={{ width: "100%" }} onClick={() => void auth.mutate()}>إعادة المحاولة</button>
      </div>
    );
  }
  // Keyed by user so nothing typed or sent carries over to another account.
  return <CustomerRequest key={customer.id} customer={customer} onSent={onSent} prefill={prefill} />;
}

/** The message for a photo that was not attached to an already saved request, or null on success. */
async function sendPhoto(userId: string, requestId: string, file: File, path: string): Promise<string | null> {
  const checked = validatePhoto(file);
  if (!checked.ok) return checked.error;
  const ok = await attachPhoto(createClient() as unknown as PhotoClient, { userId, requestId, path, file });
  return ok ? null : "تعذر رفع الصورة.";
}

function CustomerRequest({ customer, onSent, prefill }: Props & { customer: Customer }) {
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const vehicle = useVehicles(customer.id).data?.find((v) => v.id === vehicleId);
  const [addingCar, setAddingCar] = useState(false);
  const [fields, setFields] = useState({ ...emptyFields, ...prefill });
  const [photo, setPhoto] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  /** Set once the request is saved. */
  const [saved, setSaved] = useState<{ requestId: string; earlier: boolean; photoError: string | null } | null>(null);
  const sending = useRef(false);
  // Kept across retries: if a response is lost after the insert, the same id cannot create a second request.
  const requestIdRef = useRef<string | null>(null);
  const photoRef = useRef<{ file: File; path: string } | null>(null);

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    const checked = file ? validatePhoto(file) : null;
    setPhoto(file);
    setMessage(checked && !checked.ok ? checked.error : "");
  }

  /** Attaches the chosen photo to an existing request, then reports it as sent. */
  async function finish(requestId: string, earlier: boolean) {
    if (photo) {
      if (photoRef.current?.file !== photo) photoRef.current = { file: photo, path: photoPath(customer.id, requestId, newId(), photo.type) };
      const photoError = await sendPhoto(customer.id, requestId, photo, photoRef.current.path);
      if (photoError) { setSaved({ requestId, earlier, photoError }); return; }
    }
    setSaved({ requestId, earlier, photoError: null });
    // Stay here for an earlier version so the customer reads that later edits were dropped.
    if (!earlier) onSent(requestId);
  }

  async function guarded(work: () => Promise<void>) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setMessage("");
    try {
      await work();
    } catch {
      setMessage("تعذر الإرسال. تحقق من الاتصال وحاول مجدداً.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void guarded(async () => {
      const blocker = carBlocker(Boolean(vehicle), addingCar);
      if (blocker || !vehicle) { setMessage(blocker ?? ""); return; }
      const checked = validatePartRequest(fields);
      if (!checked.ok) { setMessage(checked.error); return; }
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user?.id !== customer.id) { setMessage("يلزم تسجيل الدخول قبل إرسال الطلب."); return; }
      const requestId = (requestIdRef.current ??= newId());
      const { error } = await supabase.from("marketplace_part_requests").insert({
        id: requestId,
        customer_id: customer.id,
        status: "open",
        vehicle_id: vehicle.id,
        vehicle_make: vehicle.make,
        vehicle_model: vehicle.model,
        vehicle_year: vehicle.year,
        part_name: checked.value.partName,
        contact_phone: checked.value.phone,
        notes: checked.value.notes,
        service_area: "abu_dhabi",
        fulfillment_type: "delivery",
      });
      const outcome = insertOutcome(error);
      if (outcome === "failed") { setMessage("تعذر إرسال الطلب. تأكد من بيانات حسابك وحاول مرة أخرى."); return; }
      await finish(requestId, outcome === "earlier");
    });
  }

  function startOver() {
    requestIdRef.current = null;
    photoRef.current = null;
    setSaved(null);
    setFields(emptyFields);
    setPhoto(null);
    setMessage("");
  }

  // A remounted file input looks empty, so name the file that is still held.
  const photoInput = (
    <>
      <input type="file" accept={PHOTO_ACCEPT} onChange={choosePhoto} disabled={busy} style={{ minHeight: 44 }} />
      {photo && <span>الصورة المختارة: <bdi>{photo.name}</bdi></span>}
    </>
  );

  if (saved) {
    return (
      <div>
        <div className={saved.earlier ? "gh-form-message" : "gh-signed-in"} role="status">{sentMessage(saved.earlier)}</div>
        {saved.photoError && (
          <div className="gh-request-form">
            <div className="gh-form-message full" role="alert">طلبك محفوظ، لكن لم تُرفق الصورة: {saved.photoError}</div>
            <label className="full">اختر صورة أخرى أو أعد المحاولة{photoInput}</label>
            {message && <div className="gh-form-message full" role="alert">{message}</div>}
            <button type="button" className="gh-submit" disabled={busy || !photo} onClick={() => void guarded(() => finish(saved.requestId, saved.earlier))}>{busy ? "جارٍ الرفع…" : "إعادة رفع الصورة"}</button>
          </div>
        )}
        <Link href={`/requests/${saved.requestId}`} style={linkStyle}>متابعة الطلب</Link>
        <button type="button" className="gh-outline-button" disabled={busy} onClick={startOver} style={{ minHeight: 44, marginInlineStart: 16 }}>طلب جديد</button>
      </div>
    );
  }

  return (
    <>
      {customer.email && <div className="gh-signed-in">مسجل الدخول: {customer.email}</div>}
      <MyCar onSelect={setVehicleId} onAddingChange={setAddingCar} />
      <form onSubmit={submit} className="gh-request-form" noValidate>
        <label className="full">القطعة المطلوبة<input required maxLength={200} value={fields.partName} onChange={(e) => setFields({ ...fields, partName: e.target.value })} placeholder="مثال: صدام أمامي" style={{ minHeight: 44 }} /></label>
        <label className="full">صورة القطعة (اختياري){photoInput}</label>
        <AiAssist
          text={[fields.partName, fields.notes].filter((v) => v.trim()).join("\n")}
          photo={photo}
          hasTypedContent={hasTypedContent(fields)}
          disabled={busy}
          onDraft={(draft) => setFields((current) => applyDraft(current, draft))}
        />
        <label className="full">رقم الهاتف<input required type="tel" value={fields.phone} onChange={(e) => setFields({ ...fields, phone: e.target.value })} placeholder="+971 5x xxx xxxx" dir="ltr" style={{ minHeight: 44 }} /></label>
        <label className="full">ملاحظات إضافية (اختياري)<textarea maxLength={2000} value={fields.notes} onChange={(e) => setFields({ ...fields, notes: e.target.value })} placeholder="رقم القطعة أو تفاصيل إضافية…" /></label>
        {message && <div className="gh-form-message full" role="alert">{message}</div>}
        {vehicle && !addingCar && <div className="gh-signed-in full">الطلب لسيارة: <b>{vehicleLabel(vehicle)}</b></div>}
        {addingCar && <div className="gh-login-note full">{carBlocker(true, true)}</div>}
        <button className="gh-submit" disabled={busy}>{busy ? "جارٍ إرسال الطلب…" : "إرسال طلب القطعة"}</button>
      </form>
    </>
  );
}
