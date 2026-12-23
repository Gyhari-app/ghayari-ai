export type RequestPrefill = { partName: string; notes: string };

/** Reads /?request=<part>&mpn=<number>, the link used by part pages. */
export function requestPrefill(search: string): RequestPrefill | null {
  const params = new URLSearchParams(search);
  const partName = params.get("request")?.trim().slice(0, 200);
  if (!partName) return null;
  const mpn = params.get("mpn")?.trim().slice(0, 100);
  return { partName, notes: mpn ? `رقم القطعة: ${mpn}` : "" };
}
