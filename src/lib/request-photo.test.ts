import { describe, expect, it } from "vitest";
import { attachPhoto, newId, photoPath, type PhotoClient } from "./request-photo";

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
