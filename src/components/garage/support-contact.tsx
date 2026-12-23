import { supportEmail } from "@/lib/support";

/** Shows the support address, or says plainly that none is published yet. */
export function SupportContact() {
  const email = supportEmail(process.env.NEXT_PUBLIC_SUPPORT_EMAIL);
  if (!email) return <p>لم يُنشر بريد استقبال الشكاوى بعد. سيظهر هنا قبل فتح المنصة للجمهور.</p>;
  return <p>أرسل إلى <a href={`mailto:${email}`} dir="ltr" style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>{email}</a></p>;
}
