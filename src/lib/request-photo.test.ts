import { describe, expect, it } from "vitest";
import { attachPhoto, loadRequestPhotos, newId, photoPath, PHOTO_URL_SECONDS, type PhotoClient, type PhotoReadClient } from "./request-photo";

function fakeClient(uploadError: unknown, insertError: { code?: string } | null) {
  const calls: string[] = [];
  const client: PhotoClient = {
    storage: { from: (bucket) => ({ upload: async (path) => { calls.push(`upload:${bucket}:${path}`); return { error: uploadError }; } }) },
    from: (table) => ({ insert: async (row) => { calls.push(`insert:${table}:${row.storage_path}`); return { error: insertError }; } }),
  };
  return { client, calls };
}

const args = { userId: "u", requestId: "r", path: "u/r/f.png", file: new Blob(["x"], { type: "image/png" }) };

describe("photoPath", () => {
  it("follows the {uid}/{requestId}/{uuid}.{ext} rule", () => {
    expect(photoPath("u", "r", "f", "image/jpeg")).toBe("u/r/f.jpg");
    expect(photoPath("u", "r", "f", "image/webp")).toBe("u/r/f.webp");
  });
});

describe("newId", () => {
  it("is a v4 uuid", () => {
    expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("attachPhoto", () => {
  it("uploads then records the attachment", async () => {
    const { client, calls } = fakeClient(null, null);
    expect(await attachPhoto(client, args)).toBe(true);
    expect(calls).toEqual(["upload:part-request-photos:u/r/f.png", "insert:part_request_attachments:u/r/f.png"]);
  });
  it("records nothing when the upload fails", async () => {
    const { client, calls } = fakeClient(new Error("x"), null);
    expect(await attachPhoto(client, args)).toBe(false);
    expect(calls).toHaveLength(1);
  });
  it("reports a failed attachment row", async () => {
    expect(await attachPhoto(fakeClient(null, { code: "42501" }).client, args)).toBe(false);
  });
  it("treats an already saved row as success", async () => {
    expect(await attachPhoto(fakeClient(null, { code: "23505" }).client, args)).toBe(true);
  });
});

describe("loadRequestPhotos", () => {
  function readClient(opts: {
    rows?: { request_id: string; storage_path: string }[];
    rowsError?: unknown;
    signed?: { path: string | null; signedUrl: string | null; error: string | null }[];
    signError?: unknown;
  }) {
    const calls: string[] = [];
    const client: PhotoReadClient = {
      from: (table) => ({
        select: (cols) => ({
          in: async (col, ids) => {
            calls.push(`select:${table}:${cols}:${col}:${ids.join(",")}`);
            return { data: opts.rows ?? null, error: opts.rowsError ?? null };
          },
        }),
      }),
      storage: {
        from: (bucket) => ({
          createSignedUrls: async (paths, expires) => {
            calls.push(`sign:${bucket}:${paths.join(",")}:${expires}`);
            return { data: opts.signed ?? null, error: opts.signError ?? null };
          },
        }),
      },
    };
    return { client, calls };
  }

  it("asks for nothing when there are no requests", async () => {
    const { client, calls } = readClient({});
    expect(await loadRequestPhotos(client, [])).toEqual({ byRequest: {}, failed: false, failedRequests: [] });
    expect(calls).toEqual([]);
  });

  it("groups short-lived signed links from the private bucket by request", async () => {
    const { client, calls } = readClient({
      rows: [
        { request_id: "r1", storage_path: "u/r1/a.jpg" },
        { request_id: "r1", storage_path: "u/r1/b.jpg" },
        { request_id: "r2", storage_path: "u/r2/c.jpg" },
      ],
      signed: [
        { path: "u/r1/a.jpg", signedUrl: "https://s/a", error: null },
        { path: "u/r1/b.jpg", signedUrl: "https://s/b", error: null },
        { path: "u/r2/c.jpg", signedUrl: "https://s/c", error: null },
      ],
    });
    const result = await loadRequestPhotos(client, ["r1", "r2"]);
    expect(result.failed).toBe(false);
    expect(result.failedRequests).toEqual([]);
    expect(result.byRequest.r1.map((p) => p.url)).toEqual(["https://s/a", "https://s/b"]);
    expect(result.byRequest.r2).toEqual([{ path: "u/r2/c.jpg", url: "https://s/c" }]);
    expect(calls[1]).toBe(`sign:part-request-photos:u/r1/a.jpg,u/r1/b.jpg,u/r2/c.jpg:${PHOTO_URL_SECONDS}`);
    expect(PHOTO_URL_SECONDS).toBeLessThanOrEqual(900);
  });

  it("returns no photos when there are no attachment rows", async () => {
    const { client, calls } = readClient({ rows: [] });
    expect(await loadRequestPhotos(client, ["r1"])).toEqual({ byRequest: {}, failed: false, failedRequests: [] });
    expect(calls).toHaveLength(1);
  });

  it("reports a failed row query without throwing", async () => {
    expect((await loadRequestPhotos(readClient({ rowsError: new Error("x") }).client, ["r1"])).failed).toBe(true);
  });

  it("reports a failed signing call without throwing", async () => {
    const { client } = readClient({ rows: [{ request_id: "r1", storage_path: "p" }], signError: new Error("x") });
    expect(await loadRequestPhotos(client, ["r1"])).toEqual({ byRequest: {}, failed: true, failedRequests: [] });
  });

  it("keeps the photos that signed and flags the ones that did not", async () => {
    const { client } = readClient({
      rows: [{ request_id: "r1", storage_path: "ok" }, { request_id: "r1", storage_path: "missing" }],
      signed: [{ path: "ok", signedUrl: "https://s/ok", error: null }, { path: "missing", signedUrl: null, error: "Object not found" }],
    });
    expect(await loadRequestPhotos(client, ["r1", "r2"])).toEqual({ byRequest: { r1: [{ path: "ok", url: "https://s/ok" }] }, failed: false, failedRequests: ["r1"] });
  });
});
