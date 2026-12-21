import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "زهاب موترك | سوق قطع غيار السيارات في الإمارات",
  description: "ابحث عن قطع غيار سيارتك وقارن خيارات الموردين واطلب القطعة المناسبة عبر زهاب.",
  applicationName: "ZEHAB",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#f7f8f6",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
