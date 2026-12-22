export type Health = { ok: boolean; checks: { config: boolean; database: boolean } };

/** Probes the public catalog with the anon key. Reports booleans only, never error text. */
export async function checkHealth(url: string | undefined, key: string | undefined, fetcher: typeof fetch = fetch, timeoutMs = 5000): Promise<Health> {
  if (!url || !key) return { ok: false, checks: { config: false, database: false } };
  let database = false;
  try {
    const response = await fetcher(`${url}/rest/v1/catalog_categories?select=id&limit=1`, { headers: { apikey: key }, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    database = response.ok;
  } catch {
    database = false;
  }
  return { ok: database, checks: { config: true, database } };
}
