import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "زهاب | قطع غيار السيارات",
    short_name: "زهاب",
    description: "ابحث عن قطع غيار سيارتك في الإمارات، وقارن خيارات الموردين، واطلب القطعة المناسبة عبر زهاب.",
    lang: "ar",
    dir: "rtl",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#fbfcfa",
    theme_color: "#f7f8f6",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
