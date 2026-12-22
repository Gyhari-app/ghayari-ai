import { describe, expect, it, vi } from "vitest";
import { checkHealth } from "./health";

describe("checkHealth", () => {
  it("fails without settings and does not call out", async () => {
    const fetcher = vi.fn();
    expect(await checkHealth(undefined, "k", fetcher)).toEqual({ ok: false, checks: { config: false, database: false } });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("passes when the catalog answers", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("[]"));
    expect((await checkHealth("https://db.test", "k", fetcher)).ok).toBe(true);
    expect(fetcher.mock.calls[0][0]).toBe("https://db.test/rest/v1/catalog_categories?select=id&limit=1");
  });
  it("fails on an error status or a lost connection", async () => {
    expect((await checkHealth("https://db.test", "k", vi.fn().mockResolvedValue(new Response("", { status: 401 })))).ok).toBe(false);
    expect((await checkHealth("https://db.test", "k", vi.fn().mockRejectedValue(new Error("down")))).ok).toBe(false);
  });
});
