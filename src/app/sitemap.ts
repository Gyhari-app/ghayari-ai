import type { MetadataRoute } from "next";
import { publishedParts } from "@/lib/seo";

// Newly published parts appear within an hour, without a new deployment.
export const revalidate = 3600;

const paths = ["/", "/how-it-works", "/suppliers", "/supplier-guide", "/terms", "/privacy", "/returns", "/complaints"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL;
  if (!base) return [];
  const parts = await publishedParts(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return [
    ...paths.map((path) => ({ url: new URL(path, base).href })),
    ...parts.map((part) => ({ url: new URL(`/parts/${part.id}`, base).href, lastModified: part.updated_at })),
  ];
}
