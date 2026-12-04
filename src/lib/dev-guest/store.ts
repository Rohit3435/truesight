import "server-only";
import { randomUUID, createHash } from "node:crypto";
import { readGuestObject, writeGuestObject } from "./storage";
import { isLocalDevGuestRequest } from "./config";
import type { Evidence, SocialPlatform } from "@/types/analysis";

const GUEST_TTL_MS = 24 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_IP = 6;

export type GuestSocialResult = {
  evidence: Evidence[];
  report: unknown;
  partial?: boolean;
  identityStatus?: "supported-match" | "probable" | "separate";
  reports?: import("@/lib/analysis/social-groups").GroupReport[];
  jobs?: Array<{ platform: SocialPlatform; status: string }>;
};

export type GuestSocialJob = {
  id: string;
  token: string;
  ip: string;
  createdAt: number;
  snapshot: { snapshotId: string; platform: SocialPlatform };
  snapshots?: Array<{ snapshotId: string; platform: SocialPlatform }>;
  collectionStatuses?: Array<{ platform: SocialPlatform; status: "starting" | "running" | "ready" | "failed" }>;
  profileUrl: string;
  processing: boolean;
  processingUntil?: number;
  progressMessage?: string;
  providerRetries?: number;
  rateLimitStartedAt?: number;
  pipelineVersion?: number;
  retryAfter?: number;
  status: "pending" | "running" | "complete" | "failed";
  result?: GuestSocialResult;
  error?: string;
};

const jobs = new Map<string, GuestSocialJob>();
const requestTimes = new Map<string, number[]>();

function purgeExpired(): void {
  const cutoff = Date.now() - GUEST_TTL_MS;
  for (const [id, job] of jobs) if (job.createdAt < cutoff) jobs.delete(id);
  const rateCutoff = Date.now() - RATE_WINDOW_MS;
  for (const [ip, times] of requestTimes) {
    const recent = times.filter((time) => time >= rateCutoff);
    if (recent.length) requestTimes.set(ip, recent);
    else requestTimes.delete(ip);
  }
}

export function consumeGuestRequest(ip: string, requestUrl?: string): boolean {
  if (isLocalDevGuestRequest(requestUrl)) return true;
  purgeExpired();
  const recent = requestTimes.get(ip) ?? [];
  if (recent.length >= MAX_REQUESTS_PER_IP) return false;
  recent.push(Date.now());
  requestTimes.set(ip, recent);
  return true;
}

function profileKey(ip: string, platform: SocialPlatform, profileUrl: string) {
  return `profiles/${createHash("sha256").update(`intelligence-fulltext-v3:${ip}:${platform}:${profileUrl}`).digest("hex")}.json`;
}
export async function saveGuestSocialJob(job: GuestSocialJob) {
  await writeGuestObject(`jobs/${job.id}.json`, job);
}
export async function findActiveGuestSocialJob(ip: string, platform: SocialPlatform, profileUrl: string): Promise<Pick<GuestSocialJob, "id" | "token"> | undefined> {
  purgeExpired();
  const ref = await readGuestObject<{ id: string; token: string }>(profileKey(ip, platform, profileUrl));
  if (ref) {
    const job = await getGuestSocialJob(ref.id, ref.token, ip);
    if (job) {
      if (job.status === "failed") {
        // An explicit resubmission retries this job, not a new paid collection.
        job.status = "pending";
        job.createdAt = Date.now();
        job.processing = false;
        job.providerRetries = 0;
        delete job.error;
        delete job.retryAfter;
        await saveGuestSocialJob(job);
      }
      return ref;
    }
  }
  for (const job of jobs.values()) {
    if (job.ip === ip && job.snapshot.platform === platform && job.profileUrl === profileUrl && job.status !== "failed") return { id: job.id, token: job.token };
  }
  return undefined;
}

export async function createGuestSocialJob(ip: string, profileUrl: string, inputSnapshots: GuestSocialJob["snapshot"] | GuestSocialJob["snapshot"][]): Promise<Pick<GuestSocialJob, "id" | "token">> {
  purgeExpired();
  const id = randomUUID();
  const token = randomUUID();
  const snapshots = Array.isArray(inputSnapshots) ? inputSnapshots : [inputSnapshots];
  const snapshot = snapshots[0];
  const job: GuestSocialJob = { id, token, ip, createdAt: Date.now(), snapshot, snapshots, profileUrl, processing: false, status: "pending" };
  await saveGuestSocialJob(job);
  await writeGuestObject(profileKey(ip, snapshot.platform, profileUrl), { id, token });
  jobs.set(id, job);
  return { id, token };
}

export async function getGuestSocialJob(id: string, token: string, ip: string): Promise<GuestSocialJob | undefined> {
  purgeExpired();
  const job = await readGuestObject<GuestSocialJob>(`jobs/${id}.json`);
  if (!job || job.createdAt < Date.now() - GUEST_TTL_MS || job.token !== token || job.ip !== ip) return;
  jobs.set(id, job);
  if (job.processing && (job.processingUntil ?? 0) < Date.now()) job.processing = false;
  return job;
}

export function deleteGuestSocialJob(id: string): void {
  jobs.delete(id);
}
