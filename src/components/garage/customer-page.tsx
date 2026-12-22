"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { SiteLogo } from "@/components/garage/site-logo";
import { useCustomer, type Customer } from "@/components/garage/my-car";

export const linkStyle = { display: "inline-block", minHeight: 44, lineHeight: "44px", fontWeight: 700, textDecoration: "underline" } as const;

export function LoadError({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className="supplier-message" role="alert">
      {text}
      <button type="button" className="supplier-submit" onClick={onRetry} style={{ minHeight: 44, marginTop: 8, width: "100%" }}>إعادة المحاولة</button>
    </div>
  );
}

/** Page shell for signed-in customers. children gets the current user; key on its id to reset state on account switch. */
export function CustomerPage({ title, children }: { title: string; children: (customer: Customer) => ReactNode }) {
  const auth = useCustomer();
  const customer = auth.data;
  let body;
  if (customer === null) {
    body = <div className="supplier-message">سجّل الدخول أولاً <Link href="/login" style={linkStyle}>تسجيل الدخول أو إنشاء حساب</Link></div>;
  } else if (customer) {
    body = children(customer);
  } else {
    body = auth.error
      ? <LoadError text="تعذر التحقق من حسابك. تحقق من الاتصال وحاول مجدداً." onRetry={() => void auth.mutate()} />
      : <p>جارٍ التحميل…</p>;
  }
  return (
    <main className="supplier-page" dir="rtl">
      <header className="supplier-header">
        <Link href="/" className="supplier-brand" style={{ minHeight: 44, fontSize: 21, gap: 9, color: "var(--ink)" }}><SiteLogo /></Link>
      </header>
      <h1>{title}</h1>
      {body}
    </main>
  );
}
