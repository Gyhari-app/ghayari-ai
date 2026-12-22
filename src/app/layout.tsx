import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title: "زهاب | سوق قطع غيار السيارات في الإمارات",
  description: "ابحث عن قطع غيار سيارتك في الإمارات، وقارن خيارات الموردين، واطلب القطعة المناسبة عبر زهاب.",
  applicationName: "ZEHAB",
  appleWebApp: { title: "زهاب" },
  openGraph: { siteName: "زهاب", locale: "ar_AE", type: "website" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f8f6",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
