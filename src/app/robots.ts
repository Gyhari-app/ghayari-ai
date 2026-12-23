import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL;
  // "/supplier/" keeps the public "/suppliers" and "/supplier-guide" pages crawlable.
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/auth", "/login", "/requests", "/supplier/"] },
    ...(base ? { sitemap: new URL("/sitemap.xml", base).href } : {}),
  };
}
