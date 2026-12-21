/** Photo upload for an already saved request (kept out of the component so it can be unit-tested). */

const BUCKET = "part-request-photos";
const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** crypto.randomUUID() is missing outside secure contexts; getRandomValues() is not. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Path rule from the migration: {customer_id}/{request_id}/{uuid}.{ext} */
export function photoPath(userId: string, requestId: string, fileId: string, mimeType: string): string {
  return `${userId}/${requestId}/${fileId}.${EXTENSIONS[mimeType] ?? "jpg"}`;
}

export type PhotoClient = {
  storage: {
    from(bucket: string): {
      upload(path: string, file: Blob, options: { contentType: string; upsert: boolean }): PromiseLike<{ error: unknown }>;
    };
  };
  from(table: "part_request_attachments"): {
    insert(row: { request_id: string; owner_id: string; storage_path: string }): PromiseLike<{ error: { code?: string } | null }>;
  };
};

/**
 * Safe to call again with the same path: the upload overwrites and a duplicate
 * attachment row (23505) means an earlier attempt already saved it.
 */
export async function attachPhoto(
  client: PhotoClient,
  { userId, requestId, path, file }: { userId: string; requestId: string; path: string; file: Blob },
): Promise<boolean> {
  try {
    const upload = await client.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: true });
    if (upload.error) return false;
    const row = await client.from("part_request_attachments").insert({ request_id: requestId, owner_id: userId, storage_path: path });
    return !row.error || row.error.code === "23505";
  } catch {
    return false;
  }
}
