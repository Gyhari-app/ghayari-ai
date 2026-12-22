import type { Metadata } from "next";
import { SupplierApplication } from "@/components/garage/supplier-application";
import { canonical } from "@/lib/seo";

export const metadata: Metadata = {
  title: "انضم كمورد قطع غيار في الإمارات | زهاب",
  description: "قدّم طلب انضمام متجرك أو شركتك إلى زهاب لاستقبال طلبات قطع غيار السيارات في الإمارات. نراجع بيانات نشاطك قبل تفعيل الحساب.",
  ...canonical("/suppliers"),
};

export default function SuppliersPage() {
  return <SupplierApplication />;
}
