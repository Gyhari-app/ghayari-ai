import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
const title = "غياري | سوق قطع غيار السيارات في الإمارات";
const description = "ابحث عن قطع غيار سيارتك وقارن خيارات الموردين واطلب القطعة المناسبة عبر غياري.";

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title: { default: title, template: "%s | غياري" },
  description,
  applicationName: "GHAYARI",
  openGraph: { title, description, siteName: "غياري", locale: "ar_AE", type: "website" },
  twitter: { card: "summary", title, description },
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
