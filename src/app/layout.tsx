import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GHAYARI | منصة قطع غيار السيارات",
  description: "غياري — منصة ذكية للبحث عن قطع غيار السيارات ومقارنة عروض الموردين وإدارة المخزون.",
  applicationName: "GHAYARI",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#0b1017",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
