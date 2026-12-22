/** Pure helpers for the supplier inbox (kept out of the component so they can be unit-tested). */

export function replyInsertErrorMessage(code: string | null | undefined): string {
  if (code === "23505") return "سبق أن أرسلت عرضاً لهذا الطلب";
  if (code === "42501") return "لا تملك صلاحية إرسال عرض لهذا الطلب. تأكد أن حسابك معتمد وأن الطلب ما زال مفتوحاً.";
  return "تعذر إرسال العرض. تحقق من البيانات وحاول مجدداً.";
}

/** The phone comes only from request_contact(); null or empty means the caller is not the chosen supplier. */
export function contactResult(
  phone: string | null | undefined,
  hadError: boolean,
): { ok: true; phone: string } | { ok: false; message: string } {
  if (hadError) return { ok: false, message: "تعذر جلب رقم العميل. حاول مجدداً بعد قليل." };
  const value = phone?.trim();
  if (!value) return { ok: false, message: "رقم العميل غير متاح لك. يظهر الرقم فقط للمورد الذي اختاره العميل." };
  return { ok: true, phone: value };
}

/** getUser() reports a missing session as an error; that one means signed out, any other is a failure. */
export function authUserId(userId: string | null | undefined, error: { name: string } | null): string | null {
  if (error && error.name !== "AuthSessionMissingError") throw error;
  return userId ?? null;
}

/** An update that matches no row (no longer 'sent', or blocked by RLS) returns no error, only an empty list. */
export function withdrawErrorMessage(updatedRows: number, hadError: boolean): string | null {
  if (hadError) return "تعذر سحب العرض. حاول مجدداً.";
  if (updatedRows === 0) return "لم يتم سحب العرض. ربما تغيرت حالته، مثلاً اختاره العميل أو رفضه.";
  return null;
}
