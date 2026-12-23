import { describe, expect, it, vi } from "vitest";
import { canonical, publishedParts, siteJsonLd } from "./seo";

const base = "https://example.com";
const rows = (count: number, from = 0) => Array.from({ length: count }, (_, i) => ({ id: `p${from + i}`, updated_at: "2026-12-01T00:00:00Z" }));

describe("canonical", () => {
  it("builds an absolute address", () => {
    expect(canonical("/terms", base)).toEqual({ alternates: { canonical: "https://example.com/terms" } });
  });
  it("is empty without a public address", () => {
    expect(canonical("/terms", "")).toEqual({});
  });
});

describe("siteJsonLd", () => {
  it("describes the organization and the site", () => {
    const graph = JSON.parse(siteJsonLd(base)!)["@graph"];
    expect(graph.map((node: { "@type": string }) => node["@type"])).toEqual(["Organization", "WebSite"]);
    expect(graph[0]).toMatchObject({ name: "زهاب", url: "https://example.com/", logo: "https://example.com/icon-512.png" });
  });
  it("is null without a public address", () => {
    expect(siteJsonLd("")).toBeNull();
  });
});

describe("publishedParts", () => {
  it("reads every page of published parts only", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json(rows(1000)))
      .mockResolvedValueOnce(Response.json(rows(2, 1000)));
    expect(await publishedParts("https://db.test", "key", fetcher)).toHaveLength(1002);
    expect(fetcher.mock.calls[0][0]).toContain("is_published=eq.true");
    expect(fetcher.mock.calls[1][0]).toContain("offset=1000");
  });
  it("returns nothing when the catalog fails or is not configured", async () => {
    expect(await publishedParts("https://db.test", "key", vi.fn().mockRejectedValue(new Error("down")))).toEqual([]);
    expect(await publishedParts("https://db.test", "key", vi.fn().mockResolvedValue(new Response("", { status: 500 })))).toEqual([]);
    expect(await publishedParts(undefined, undefined)).toEqual([]);
  });
});
