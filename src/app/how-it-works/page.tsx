import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/garage/info-page";
import { canonical } from "@/lib/seo";

export const metadata: Metadata = {
  title: "كيف تطلب قطعة | زهاب",
  description: "خطوات طلب قطعة غيار عبر زهاب واستقبال عروض الموردين المعتمدين.",
  ...canonical("/how-it-works"),
};

const link = { display: "inline-flex", alignItems: "center", minHeight: 44, fontWeight: 700, textDecoration: "underline" } as const;

export default function HowItWorksPage() {
  return (
    <InfoPage
      title="كيف تطلب قطعة"
      intro="تطلب القطعة مرة واحدة، ويرد عليك الموردون المعتمدون بعروضهم، وتختار ما يناسبك."
      sections={[
        { title: "أرسل طلبك", items: ["سجّل الدخول ثم احفظ سيارتك: الماركة والموديل وسنة الصنع.", "اكتب اسم القطعة ورقم هاتفك، وأضف صورة إن أردت (JPG أو PNG أو WebP حتى ٥ ميغابايت).", "رقم هاتفك لا يظهر للموردين عند إرسال الطلب."] },
        { title: "قارن العروض", items: ["تظهر العروض في صفحة «طلباتي»: السعر والتوفر ومدة التجهيز وملاحظة المورد.", "مطابقة القطعة لسيارتك غير مؤكدة من زهاب. تأكد منها مع المورد قبل الشراء."] },
        { title: "اختر المورد", items: ["اختيار العرض نهائي ولا يمكن تغيير المورد بعده.", "بعد الاختيار يستطيع المورد المختار وحده رؤية رقم هاتفك للتنسيق معك.", "الدفع لا يتم عبر الموقع حالياً."] },
      ]}
    >
      <Link href="/" style={link}>اطلب قطعة</Link>
      <Link href="/requests" style={link}>طلباتي</Link>
    </InfoPage>
  );
}
