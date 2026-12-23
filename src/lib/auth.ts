/** Only same-site paths are allowed after sign-in; anything else goes home. */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/")) return "/";
  try {
    const base = "https://ghayari.invalid";
    const url = new URL(next, base);
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : "/";
  } catch {
    return "/";
  }
}

export function friendlyAuthError(error: { message: string; code?: string }): string {
  const message = error.message.toLowerCase();
  if (error.code === "signup_disabled" || message.includes("signups not allowed")) return "التسجيل مغلق حالياً. سنفتحه قريباً، حاول لاحقاً.";
  if (error.code === "user_already_exists" || message.includes("already registered")) return "هذا البريد مسجل لدينا. سجّل الدخول بدلاً من إنشاء حساب.";
  if (message.includes("invalid login credentials")) return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
  if (message.includes("email not confirmed")) return "أكّد بريدك الإلكتروني من رسالة التفعيل، ثم سجّل الدخول.";
  if (error.code === "weak_password" || message.includes("weak password")) return "اختر كلمة مرور أقوى، لا تقل عن 8 أحرف.";
  if (message.includes("rate limit")) return "محاولات كثيرة في وقت قصير. انتظر قليلاً ثم حاول مجدداً.";
  return "تعذر إكمال الطلب الآن. تحقق من البيانات والاتصال وحاول مرة أخرى.";
}
