import Link from "next/link";
import { InfoPage } from "@/components/garage/info-page";

export default function NotFound() {
  return <InfoPage title="الصفحة غير موجودة" intro="قد يكون الرابط قديماً أو فيه خطأ." sections={[]}><Link href="/" className="auth-link">العودة إلى الرئيسية</Link></InfoPage>;
}
