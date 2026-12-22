import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/garage/info-page";
import { canonical } from "@/lib/seo";

export const metadata: Metadata = {
  title: "دليل الموردين | زهاب",
  description: "كيف ينضم المورد إلى زهاب ويستقبل طلبات القطع ويرد عليها.",
  ...canonical("/supplier-guide"),
};

const link = { display: "inline-flex", alignItems: "center", minHeight: 44, fontWeight: 700, textDecoration: "underline" } as const;

export default function SupplierGuidePage() {
  return (
    <InfoPage
      title="دليل الموردين"
      intro="للمتاجر والموردين: من طلب الانضمام حتى التواصل مع العميل."
      sections={[
        { title: "انضم", items: ["أنشئ حساباً وقدّم طلب الانضمام ببيانات نشاطك.", "تراجع إدارة زهاب الطلب. لا تظهر لك طلبات العملاء قبل اعتماد حسابك."] },
        { title: "رُدّ على الطلبات", items: ["تجد الطلبات المفتوحة في «صندوق الطلبات»، ومعها صور العميل إن وجدت.", "لكل طلب عرض واحد: السعر والتوفر ومدة التجهيز بالساعات وملاحظة. يمكنك ترك السعر فارغاً.", "لا يمكن تعديل العرض بعد إرساله. يمكنك سحبه فقط، ولا ترسل بعدها عرضاً جديداً لنفس الطلب."] },
        { title: "بعد أن يختارك العميل", items: ["ينتقل الطلب إلى «طلبات فزتَ بها»، ويمكنك عندها عرض رقم العميل.", "استخدم رقم العميل لتنفيذ طلبه فقط.", "تأكد من مطابقة القطعة لسيارة العميل قبل تسليمها. وإذا أُلغي الطلب لا يعود الرقم متاحاً."] },
      ]}
    >
      <Link href="/suppliers" style={link}>قدّم طلب الانضمام</Link>
      <Link href="/supplier/requests" style={link}>صندوق الطلبات</Link>
    </InfoPage>
  );
}
