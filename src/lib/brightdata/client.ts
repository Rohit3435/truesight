import "server-only";
import { requireServerValue, serverEnv } from "@/lib/config/env";
import type { SocialJob, SocialPlatform } from "@/types/analysis";

const BASE_URL = "https://api.brightdata.com/datasets/v3";
const datasetFor: Record<SocialPlatform, string | undefined> = {
  instagram: serverEnv.brightDataInstagramDatasetId, linkedin: serverEnv.brightDataLinkedInDatasetId, x: serverEnv.brightDataXDatasetId,
};
const downloads = new Map<string, { expires: number; result: Promise<unknown[]> }>();

async function brightFetch(path: string, init?: RequestInit) {
  const token = requireServerValue(serverEnv.brightDataToken, "BRIGHT_DATA_API_TOKEN");
  const response = await fetch(`${BASE_URL}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init?.headers }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (response.status === 429) throw new BrightDataError("Bright Data rate limit reached. Retrying may succeed later.", response.status, true);
  if (!response.ok) {
    if (response.status === 404 && path.startsWith("/progress/")) throw new BrightDataError("Bright Data snapshot was not found or has expired.", response.status, false);
    const detail = (await response.text()).replaceAll(token, "[redacted]").slice(0, 400);
    throw new BrightDataError(`Bright Data request failed (${response.status}): ${detail}`, response.status, response.status >= 500);
  }
  return response;
}

export class BrightDataError extends Error {
  constructor(message: string, readonly status: number, readonly retryable: boolean) {
    super(message);
    this.name = "BrightDataError";
  }
}

/** Starts the documented asynchronous dataset flow and returns its snapshot id. */
export async function triggerProfileCollection(platform: SocialPlatform, profileUrl: string): Promise<SocialJob> {
  const datasetId = requireServerValue(datasetFor[platform], `BRIGHT_DATA_${platform.toUpperCase()}_DATASET_ID`);
  const response = await brightFetch(`/trigger?dataset_id=${encodeURIComponent(datasetId)}&include_errors=true`, {
    method: "POST", body: JSON.stringify({ input: [{ url: profileUrl }], limit_per_input: 1 }),
  });
  const data = await response.json() as { snapshot_id?: unknown };
  if (typeof data.snapshot_id !== "string" || !data.snapshot_id) throw new Error("Bright Data did not return a snapshot ID.");
  return { snapshotId: data.snapshot_id, platform, status: "starting" };
}

/** Read-only billing permission can use a separate Finance key. Never changes billing. */
export async function getFreeCollectionCredits(): Promise<{ is_enabled: boolean; left_credits: number }> {
  const token = requireServerValue(process.env.BRIGHT_DATA_BILLING_READ_TOKEN || serverEnv.brightDataToken, "BRIGHT_DATA_API_TOKEN");
  const response = await fetch("https://api.brightdata.com/trials/free_tier", {
    headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new BrightDataError(`Bright Data free-quota verification failed (HTTP ${response.status}): ${(await response.text()).replaceAll(token, "[redacted]").slice(0, 400)}${response.status === 403 ? " A billing.read API key is required; no collection was started." : ""}`, response.status, response.status >= 500 || response.status === 429);
  const data = await response.json();
  if (typeof data.is_enabled !== "boolean" || !Number.isFinite(data.left_credits) || data.left_credits < 0) throw new Error("Bright Data returned invalid free-credit data.");
  return data;
}

/** Read-only lookup: verify the actual snapshot input before reusing account data. */
export async function findReusableCollection(platform: SocialPlatform, profileUrl: string): Promise<SocialJob | undefined> {
  const datasetId = requireServerValue(datasetFor[platform], `BRIGHT_DATA_${platform.toUpperCase()}_DATASET_ID`);
  const snapshots: unknown = await (await brightFetch(`/snapshots?dataset_id=${encodeURIComponent(datasetId)}`)).json();
  if (!Array.isArray(snapshots)) throw new Error("Bright Data returned an invalid snapshot list.");
  const canonical = (url: string) => { const parsed = new URL(url); return parsed.hostname.replace(/^www\./, "").replace(/^twitter\.com$/, "x.com").toLowerCase() + parsed.pathname.replace(/\/$/, "").toLowerCase(); };
  for (const snapshot of snapshots.slice(0, 20)) {
    if (snapshot.status !== "ready" || !snapshot.id || Date.now() - Date.parse(snapshot.created) > 7 * 86400_000) continue;
    const rows = await downloadCollection(snapshot.id);
    if (rows.length > 0 && rows.every((row) => {
      if (!row || typeof row !== "object") return false;
      const item = row as Record<string, unknown>;
      const input = item.input as { url?: string } | undefined;
      return [input?.url, item.profile_url, item.url].some((url) => { try { return typeof url === "string" && canonical(url) === canonical(profileUrl); } catch { return false; } });
    })) return { snapshotId: snapshot.id, platform, status: "ready" };
  }
}

export async function getCollectionStatus(snapshotId: string): Promise<Pick<SocialJob, "snapshotId" | "status">> {
  const data = await (await brightFetch(`/progress/${encodeURIComponent(snapshotId)}`)).json() as { status?: unknown };
  if (data.status !== "starting" && data.status !== "running" && data.status !== "ready" && data.status !== "failed") {
    throw new Error("Bright Data returned an unknown snapshot status.");
  }
  return { snapshotId, status: data.status };
}

export async function downloadCollection(snapshotId: string): Promise<unknown[]> {
  const cached = downloads.get(snapshotId);
  if (cached && cached.expires > Date.now()) return cached.result;
  for (const [id, item] of downloads) if (item.expires <= Date.now()) downloads.delete(id);
  if (downloads.size >= 20) downloads.delete(downloads.keys().next().value!);
  const result = (async () => {
    const data: unknown = await (await brightFetch(`/snapshot/${encodeURIComponent(snapshotId)}?format=json`)).json();
    if (!Array.isArray(data)) throw new Error("Bright Data returned an invalid snapshot payload.");
    return data;
  })();
  downloads.set(snapshotId, { expires: Date.now() + 60_000, result });
  try { return await result; } catch (error) { downloads.delete(snapshotId); throw error; }
}
