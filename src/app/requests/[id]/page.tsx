import { RequestDetail } from "@/components/garage/request-detail";

export const metadata = { title: "متابعة الطلب | غياري" };

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RequestDetail id={id} />;
}
