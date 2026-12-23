import type { RequestStatus } from "@/lib/requests";

export type AdminStatus = "fulfilled" | "cancelled";

/** Mirrors the transitions admin_set_request_status() allows. */
export function adminActions(status: RequestStatus): AdminStatus[] {
  if (status === "open" || status === "offers_received") return ["cancelled"];
  if (status === "supplier_chosen" || status === "in_progress") return ["fulfilled", "cancelled"];
  return [];
}

export function adminStatusErrorMessage(code: string | undefined): string {
  if (code === "55000") return "تغيّرت حالة الطلب ولم يعد هذا الإجراء ممكناً. حدّث القائمة.";
  if (code === "42501") return "حسابك لا يملك صلاحية الإدارة لهذا الإجراء.";
  // PostgREST: the function is not in the database yet (migration not applied).
  if (code === "PGRST202") return "تغيير الحالة غير مفعّل بعد في قاعدة البيانات.";
  return "لم يتم تحديث الحالة. تحقق من الاتصال وحاول مجدداً.";
}
