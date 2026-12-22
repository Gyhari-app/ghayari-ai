"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { SiteLogo } from "@/components/garage/site-logo";
import { friendlyAuthError } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";

export function AuthPanel({ linkFailed = false, nextPath = "/" }: { linkFailed?: boolean; nextPath?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(linkFailed ? "تعذر فتح رابط التفعيل. إن سبق أن فتحته فحسابك مفعّل، جرّب تسجيل الدخول." : "");
  const [notice, setNotice] = useState("");
  const isLogin = mode === "login";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const auth = createClient().auth;
      const credentials = { email: email.trim(), password };
      const { data, error: authError } = isLogin
        ? await auth.signInWithPassword(credentials)
        : await auth.signUp({ ...credentials, options: { emailRedirectTo: `${window.location.origin}/auth/callback${nextPath === "/" ? "" : `?next=${encodeURIComponent(nextPath)}`}` } });
      if (authError) setError(friendlyAuthError(authError));
      else if (data.session) router.replace(nextPath);
      else setNotice("أرسلنا رابط تأكيد إلى بريدك. افتحه لتفعيل حسابك، ثم سجّل الدخول.");
    } catch {
      setError(friendlyAuthError({ message: "" }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="supplier-page" dir="rtl">
      <header className="supplier-header">
        <Link href="/" className="supplier-brand"><SiteLogo /></Link>
        <Link href="/" className="auth-link">العودة إلى السوق</Link>
      </header>
      <section className="auth-card">
        <h1>{isLogin ? "تسجيل الدخول" : "إنشاء حساب"}</h1>
        <p>{isLogin ? "سجّل الدخول لمتابعة طلباتك وعروض الموردين." : "حساب واحد لطلب القطع أو للانضمام كمورد."}</p>
        {notice && <div className="supplier-success" role="status">{notice}</div>}
        <form onSubmit={handleSubmit}>
          <label htmlFor="auth-email">البريد الإلكتروني</label>
          <input id="auth-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" dir="ltr" />
          <label htmlFor="auth-password">كلمة المرور</label>
          <input id="auth-password" type="password" autoComplete={isLogin ? "current-password" : "new-password"} minLength={isLogin ? undefined : 8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder={isLogin ? undefined : "8 أحرف على الأقل"} dir="ltr" />
          {error && <div className="supplier-message" role="alert">{error}</div>}
          <button className="supplier-submit" type="submit" disabled={busy}>
            {busy ? "جارٍ المعالجة…" : isLogin ? "تسجيل الدخول" : "إنشاء الحساب"}
            {!busy && <ArrowLeft size={16} aria-hidden="true" />}
          </button>
        </form>
        {!isLogin && <p>بإنشاء الحساب توافق على <Link href="/terms" className="auth-link">الشروط</Link> و<Link href="/privacy" className="auth-link">سياسة الخصوصية</Link>.</p>}
        <div className="auth-switch">
          {isLogin ? "أول مرة هنا؟" : "لديك حساب بالفعل؟"}
          <button type="button" className="auth-link" onClick={() => { setMode(isLogin ? "signup" : "login"); setError(""); setNotice(""); }}>
            {isLogin ? "أنشئ حساباً" : "سجّل الدخول"}
          </button>
        </div>
      </section>
    </main>
  );
}
