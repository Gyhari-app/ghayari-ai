import type { Metadata } from "next";
import { GarageApp } from "@/components/garage/garage-app";
import { canonical, siteJsonLd } from "@/lib/seo";

export const metadata: Metadata = canonical("/");

export default function Home() {
  const jsonLd = siteJsonLd();
  return (
    <>
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />}
      <GarageApp />
    </>
  );
}
