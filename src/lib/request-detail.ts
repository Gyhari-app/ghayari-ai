/** Pure helpers for the customer's request pages (kept out of the components so they can be unit-tested). */

import { requestStatusLabel, requestTimeline, type RequestStatus } from "@/lib/requests";

export type ReplyStatus = "sent" | "chosen" | "declined" | "withdrawn";

/** A non-uuid id would be a database error; to the customer it is simply "not found". */
export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export type TimelineView =
  | { kind: "steps"; steps: { status: RequestStatus; label: string; state: "done" | "current" | "todo" }[] }
  | { kind: "off"; label: string };

/** Statuses off the happy path are shown by name only, so no progress is implied. */
export function timelineView(status: RequestStatus): TimelineView {
  const current = requestTimeline.indexOf(status);
  if (current === -1) return { kind: "off", label: requestStatusLabel[status] ?? status };
  return {
    kind: "steps",
    steps: requestTimeline.map((step, i) => ({
      status: step,
      label: requestStatusLabel[step],
      state: i < current ? "done" : i === current ? "current" : "todo",
    })),
  };
}

export function offeredReplies<T extends { status: ReplyStatus }>(replies: T[]): T[] {
  return replies.filter((r) => r.status !== "withdrawn");
}

/** Mirrors the conditions in choose_reply(). */
export function canChoose(request: RequestStatus, reply: ReplyStatus): boolean {
  return reply === "sent" && (request === "open" || request === "offers_received");
}

/** Error codes raised by choose_reply(). No code (e.g. a lost connection) leaves the outcome unknown. */
export function chooseErrorMessage(code: string | null | undefined): string {
  if (code === "P0002") return "هذا العرض لم يعد متاحاً.";
  if (code === "55000") return "تم اختيار مورد لهذا الطلب مسبقاً، أو أن الطلب مغلق.";
  if (code === "42501") return "لا تملك صلاحية اختيار عرض لهذا الطلب.";
  return "تعذر تأكيد الاختيار. تحقق من حالة الطلب ثم حاول مجدداً.";
}

export function leadTimeLabel(hours: number | null): string {
  return hours === null ? "غير محددة" : `${hours} ساعة`;
}
