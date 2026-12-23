import type { Metadata } from "next";

/** Canonical link for a public page. Empty until the public address is set, so no page points at a wrong host. */
export function canonical(path: string, base = process.env.NEXT_PUBLIC_SITE_URL): Pick<Metadata, "alternates"> {
  return base ? { alternates: { canonical: new URL(path, base).href } } : {};
}

/** Organization and WebSite structured data for the home page, or null until the public address is set. */
export function siteJsonLd(base = process.env.NEXT_PUBLIC_SITE_URL): string | null {
  if (!base) return null;
  const url = new URL("/", base).href;
  const names = { name: "زهاب", alternateName: "ZEHAB" };
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": `${url}#organization`, ...names, url, logo: new URL("/icon-512.png", base).href },
      { "@type": "WebSite", "@id": `${url}#website`, ...names, url, inLanguage: "ar", publisher: { "@id": `${url}#organization` } },
    ],
  }).replace(/</g, "\\u003c");
}

export type PublishedPart = { id: string; updated_at: string };

const PAGE = 1000;
// A sitemap file may hold 50,000 addresses; the rest is left for the fixed pages.
const MAX_PARTS = 49_000;

/** Lists published parts with the anon key. Returns what was read so far if the catalog cannot be reached. */
export async function publishedParts(url: string | undefined, key: string | undefined, fetcher: typeof fetch = fetch, timeoutMs = 5000): Promise<PublishedPart[]> {
  const parts: PublishedPart[] = [];
  if (!url || !key) return parts;
  try {
    while (parts.length < MAX_PARTS) {
      const response = await fetcher(
        `${url}/rest/v1/catalog_products?select=id,updated_at&is_published=eq.true&order=id&limit=${PAGE}&offset=${parts.length}`,
        { headers: { apikey: key }, signal: AbortSignal.timeout(timeoutMs) },
      );
      if (!response.ok) break;
      const rows = (await response.json()) as PublishedPart[];
      parts.push(...rows);
      if (rows.length < PAGE) break;
    }
  } catch {
    // The fixed pages stay in the sitemap when the catalog is unreachable.
  }
  return parts;
}
