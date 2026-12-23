import Link from "next/link";
import { linkStyle } from "@/components/garage/customer-page";

const pages = [
  { href: "/admin", label: "حالة التشغيل" },
  { href: "/admin/requests", label: "طلبات القطع" },
  { href: "/admin/suppliers", label: "الموردون" },
  { href: "/admin/quality", label: "جودة الكتالوج" },
];

export function AdminNav() {
  return <nav aria-label="صفحات الإدارة" style={{ display: "flex", flexWrap: "wrap", gap: 18 }}>{pages.map((p) => <Link key={p.href} href={p.href} style={linkStyle}>{p.label}</Link>)}</nav>;
}
