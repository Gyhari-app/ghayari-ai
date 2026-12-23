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

/** Signed photo links last this long; the viewers refresh them before they expire. */
export const PHOTO_URL_SECONDS = 600;

export type RequestPhoto = { path: string; url: string };
/** failed: the lookup as a whole failed. failedRequests: requests with at least one photo that could not be signed. */
export type RequestPhotos = { byRequest: Record<string, RequestPhoto[]>; failed: boolean; failedRequests: string[] };

export type PhotoReadClient = {
  from(table: "part_request_attachments"): {
    select(columns: "request_id,storage_path"): {
      in(column: "request_id", values: string[]): PromiseLike<{
        data: { request_id: string; storage_path: string }[] | null;
        error: unknown;
      }>;
    };
  };
  storage: {
    from(bucket: string): {
      createSignedUrls(paths: string[], expiresIn: number): PromiseLike<{
        data: { path: string | null; signedUrl: string | null; error: string | null }[] | null;
        error: unknown;
      }>;
    };
  };
};

/**
 * Short-lived signed links for the photos of the given requests, from the private
 * bucket. RLS and the storage policies decide which rows and objects the caller
 * may see; nothing here is public. Never throws: failures are reported so the
 * page can say so quietly and still show the rest.
 */
export async function loadRequestPhotos(client: PhotoReadClient, requestIds: string[]): Promise<RequestPhotos> {
  const byRequest: Record<string, RequestPhoto[]> = {};
  const whole = (failed: boolean): RequestPhotos => ({ byRequest, failed, failedRequests: [] });
  if (requestIds.length === 0) return whole(false);
  try {
    const rows = await client.from("part_request_attachments").select("request_id,storage_path").in("request_id", requestIds);
    if (rows.error) return whole(true);
    const list = rows.data ?? [];
    if (list.length === 0) return whole(false);
    const signed = await client.storage.from(BUCKET).createSignedUrls(list.map((r) => r.storage_path), PHOTO_URL_SECONDS);
    if (signed.error || !signed.data) return whole(true);
    const urls = new Map<string, string>();
    for (const item of signed.data) {
      if (!item.error && item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
    }
    const failedRequests = new Set<string>();
    for (const row of list) {
      const url = urls.get(row.storage_path);
      if (!url) { failedRequests.add(row.request_id); continue; }
      (byRequest[row.request_id] ??= []).push({ path: row.storage_path, url });
    }
    return { byRequest, failed: false, failedRequests: [...failedRequests] };
  } catch {
    return whole(true);
  }
}
