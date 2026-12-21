"use client";

import { useState } from "react";
import useSWR from "swr";
import { createClient } from "@/lib/supabase/client";
import { loadRequestPhotos, PHOTO_URL_SECONDS, type PhotoReadClient, type RequestPhoto, type RequestPhotos } from "@/lib/request-photo";

const EMPTY: RequestPhotos = { byRequest: {}, failed: false, failedRequests: [] };

/**
 * Signed links for the photos of these requests, from the private bucket. Refreshed
 * before the links expire; a failure never breaks the page that shows them.
 */
export function useRequestPhotos(scope: string, requestIds: string[]): RequestPhotos {
  const ids = [...requestIds].sort();
  const { data } = useSWR(
    ids.length ? (["request-photos", scope, ids.join(",")] as const) : null,
    () => loadRequestPhotos(createClient() as unknown as PhotoReadClient, ids),
    { refreshInterval: (PHOTO_URL_SECONDS - 120) * 1000 },
  );
  return data ?? EMPTY;
}

function Thumb({ photo, alt }: { photo: RequestPhoto; alt: string }) {
  const [broken, setBroken] = useState(false);
  const box = { width: 96, height: 96, borderRadius: 9, border: "1px solid var(--line)" } as const;
  if (broken) {
    return <div role="img" aria-label={alt} style={{ ...box, display: "grid", placeItems: "center", fontSize: 10, color: "#805b27", background: "#fff4e5", textAlign: "center", padding: 6 }}>تعذر عرض الصورة</div>;
  }
  return (
    <a href={photo.url} target="_blank" rel="noopener noreferrer" style={{ display: "block", minWidth: 44, minHeight: 44 }} aria-label={`${alt}، فتح الصورة بالحجم الكامل`}>
      {/* A short-lived signed link from a private bucket: next/image would cache it under its own URL. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.url} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} style={{ ...box, objectFit: "cover", display: "block" }} />
    </a>
  );
}

const noteStyle = { fontSize: 11, color: "#805b27", margin: "6px 0" } as const;

/** A quiet page-level note for when the photo lookup failed as a whole. */
export function PhotosUnavailable({ photos }: { photos: RequestPhotos }) {
  return photos.failed ? <p style={noteStyle}>تعذر تحميل الصور حالياً. حاول إعادة تحميل الصفحة بعد قليل.</p> : null;
}

/** Thumbnails of one request's photos; renders nothing when there are none. */
export function PhotoStrip({ photos, requestId, partName }: { photos: RequestPhotos; requestId: string; partName: string }) {
  const list = photos.byRequest[requestId] ?? [];
  const someFailed = photos.failedRequests.includes(requestId);
  if (list.length === 0) return someFailed ? <p style={noteStyle}>تعذر تحميل صور هذا الطلب حالياً.</p> : null;
  return (
    <div>
      <ul aria-label="صور الطلب" style={{ listStyle: "none", padding: 0, margin: "8px 0", display: "flex", flexWrap: "wrap", gap: 8 }}>
        {list.map((photo, i) => (
          <li key={photo.path}>
            <Thumb key={photo.url} photo={photo} alt={`صورة ${partName}${list.length > 1 ? ` (${i + 1} من ${list.length})` : ""}`} />
          </li>
        ))}
      </ul>
      {someFailed && <p style={noteStyle}>تعذر تحميل بعض الصور.</p>}
    </div>
  );
}
