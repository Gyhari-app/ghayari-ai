import type { MetadataRoute } from "next";

const paths = ["/", "/how-it-works", "/suppliers", "/supplier-guide", "/terms", "/privacy", "/returns", "/complaints"];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL;
  return base ? paths.map((path) => ({ url: new URL(path, base).href })) : [];
}
