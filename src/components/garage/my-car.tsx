"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import useSWR from "swr";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { validateVehicle, vehicleLabel } from "@/lib/requests";
import { authUserId } from "@/lib/supplier-inbox";

export type Vehicle = { id: string; make: string; model: string; year: number | null };
export type Customer = { id: string; email: string | null; isAdmin: boolean };

/** An anonymous session counts as signed out. */
async function loadCustomer(): Promise<Customer | null> {
  const { data, error } = await createClient().auth.getUser();
  const id = authUserId(data.user?.is_anonymous ? null : data.user?.id, error);
  return id ? { id, email: data.user?.email ?? null, isAdmin: data.user?.app_metadata?.role === "admin" } : null;
}

/** data: undefined while loading, null when signed out. */
export function useCustomer() {
  const auth = useSWR("request-customer", loadCustomer);
  const mutate = auth.mutate;
  useEffect(() => {
    const { data: listener } = createClient().auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
      const user = session?.user;
      void mutate(user && !user.is_anonymous ? { id: user.id, email: user.email ?? null, isAdmin: user.app_metadata?.role === "admin" } : null, { revalidate: false });
    });
    return () => listener.subscription.unsubscribe();
  }, [mutate]);
  return auth;
}

async function loadVehicles([, userId]: readonly [string, string]): Promise<Vehicle[]> {
  const { data, error } = await createClient()
    .from("customer_vehicles")
    .select("id,make,model,year")
    .eq("owner_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Vehicle[];
}

export function useVehicles(userId: string | undefined) {
  return useSWR(userId ? (["customer-vehicles", userId] as const) : null, loadVehicles);
}

const emptyCar = { make: "", model: "", year: "" };

export function MyCar({ onSelect, onAddingChange }: { onSelect: (vehicleId: string) => void; onAddingChange?: (adding: boolean) => void }) {
  const userId = useCustomer().data?.id;
  const vehicles = useVehicles(userId);
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [car, setCar] = useState(emptyCar);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  const list = vehicles.data;
  // The newest car is preselected.
  const selected = list?.some((v) => v.id === picked) ? picked : (list?.[0]?.id ?? null);
  useEffect(() => {
    if (selected) onSelect(selected);
  }, [selected, onSelect]);
  useEffect(() => {
    onAddingChange?.(adding);
  }, [adding, onAddingChange]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || !userId) return;
    const checked = validateVehicle(car);
    if (!checked.ok) { setMessage(checked.error); return; }
    saving.current = true;
    setBusy(true);
    setMessage("");
    const { data, error } = await createClient()
      .from("customer_vehicles")
      .insert({ owner_id: userId, ...checked.value })
      .select("id,make,model,year")
      .single();
    if (error || !data) setMessage("تعذر حفظ السيارة. حاول مجدداً.");
    else {
      await vehicles.mutate((current) => [data as Vehicle, ...(current ?? [])], { revalidate: false });
      setPicked((data as Vehicle).id);
      setCar(emptyCar);
      setAdding(false);
    }
    saving.current = false;
    setBusy(false);
  }

  // Cached data wins over errors so a failed revalidation never unmounts the form.
  if (!list) {
    if (!vehicles.error) return <p>جارٍ تحميل سياراتك…</p>;
    return (
      <div className="gh-form-message" role="alert">
        تعذر تحميل سياراتك.
        <button type="button" className="gh-submit" style={{ width: "100%" }} onClick={() => void vehicles.mutate()}>إعادة المحاولة</button>
      </div>
    );
  }

  const showForm = adding || list.length === 0;
  return (
    <section aria-label="سيارتي">
      {list.length === 0 ? <p>أضف سيارتك مرة واحدة ونحفظها لطلباتك القادمة.</p> : (
        <div role="group" aria-label="اختر سيارتك" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {list.map((v) => (
            <button key={v.id} type="button" aria-pressed={v.id === selected} onClick={() => setPicked(v.id)} className={v.id === selected ? "gh-link-button" : "gh-outline-button"} style={{ minHeight: 44 }}>
              {vehicleLabel(v)}
            </button>
          ))}
          <button type="button" className="gh-outline-button" style={{ minHeight: 44 }} aria-expanded={adding} onClick={() => { setMessage(""); setAdding(!adding); }}>{adding ? "إلغاء" : "إضافة سيارة أخرى"}</button>
        </div>
      )}
      {showForm && (
        <form className="gh-request-form" onSubmit={save} noValidate>
          <label>ماركة السيارة<input required maxLength={80} value={car.make} onChange={(e) => setCar({ ...car, make: e.target.value })} placeholder="تويوتا" style={{ minHeight: 44 }} /></label>
          <label>الموديل<input required maxLength={80} value={car.model} onChange={(e) => setCar({ ...car, model: e.target.value })} placeholder="لاندكروزر" style={{ minHeight: 44 }} /></label>
          <label className="full">سنة الصنع (اختياري)<input inputMode="numeric" dir="ltr" value={car.year} onChange={(e) => setCar({ ...car, year: e.target.value })} placeholder="2022" style={{ minHeight: 44 }} /></label>
          {message && <div className="gh-form-message full" role="alert">{message}</div>}
          <button className="gh-submit" disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ السيارة"}</button>
        </form>
      )}
    </section>
  );
}
