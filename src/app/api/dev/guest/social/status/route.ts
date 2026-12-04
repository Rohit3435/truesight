import { NextResponse } from "next/server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { downloadCollection, getCollectionStatus, BrightDataError } from "@/lib/brightdata/client";
import { normalizeBrightDataRows } from "@/lib/brightdata/normalize";
import { requireDevGuestMode, DevGuestDisabledError } from "@/lib/dev-guest/config";
import { saveGuestSocialJob, getGuestSocialJob, type GuestSocialJob } from "@/lib/dev-guest/store";
import { analyzeGuestSocialWithRag } from "@/lib/dev-guest/rag";
import { claimGuestJob } from "@/lib/dev-guest/storage";
import { GroqProviderError } from "@/lib/ai/groq";
import { advanceGroupedReports, cachedGroupReports, hasCurrentSummary, type GroupReport } from "@/lib/analysis/social-groups";
import { publicError } from "@/lib/http/public-error";
import type { Evidence } from "@/types/analysis";

const requestSchema = z.object({ jobId: z.string().uuid(), guestToken: z.string().uuid() });
export const maxDuration = 300;

export async function POST(request: Request) {
  let job: GuestSocialJob | undefined;
  let release: (() => Promise<void>) | undefined;
  try {
    requireDevGuestMode(request.url);
    const { jobId, guestToken } = requestSchema.parse(await request.json());
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local-development";
    job = await getGuestSocialJob(jobId, guestToken, ip);
    if (!job) return NextResponse.json({ error: "This analysis has expired. Please return to the scan form." }, { status: 404 });
    if (job.status === "complete" && job.result && (cachedGroupReports(job.result).length === 0 || cachedGroupReports(job.result).every(hasCurrentSummary))) return NextResponse.json({ status: "complete", ...job.result });
    if (job.status === "failed" && (job as GuestSocialJob & { cachedEvidence?: Evidence[] }).cachedEvidence?.length && job.pipelineVersion !== 2) {
      job.status = "pending"; job.pipelineVersion = 2; job.providerRetries = 0;
      delete job.error; delete job.retryAfter; delete job.rateLimitStartedAt;
      await saveGuestSocialJob(job);
    }
    if (job.status === "failed") return NextResponse.json({ status: "failed", error: publicError(new Error(job.error)) });
    if (job.retryAfter && job.retryAfter > Date.now()) return NextResponse.json({ status: "pending", stage: "analyzing", message: "Analysis is temporarily busy. Your progress has been saved.", retryAfterMs: job.retryAfter - Date.now() });
    release = await claimGuestJob(job.id);
    if (!release) return NextResponse.json({ status: "pending", stage: "analyzing", message: "Preparing your report." });
    // Re-read after acquiring the lease to avoid overwriting another poll's completed work.
    job = await getGuestSocialJob(jobId, guestToken, ip);
    if (!job) throw new Error("Analysis expired.");
    if (job.status === "complete" && job.result && (cachedGroupReports(job.result).length === 0 || cachedGroupReports(job.result).every(hasCurrentSummary))) return NextResponse.json({ status: "complete", ...job.result });
    const active = job as GuestSocialJob & { cachedEvidence?: Evidence[]; cachedPartial?: boolean; completedReports?: GroupReport[]; groupIds?: Record<string, string> };
    if (job.status === "complete" && job.result) {
      active.completedReports = cachedGroupReports(job.result);
      active.cachedEvidence ??= active.completedReports.flatMap(group => group.evidence);
      job.status = "pending";
    }
    let evidence = active.cachedEvidence;
    let partial = active.cachedPartial ?? false;
    if (!evidence) {
      const snapshots = job.snapshots ?? [job.snapshot];
      const outcomes = await Promise.all(snapshots.map(async snapshot => {
        try { return { ...snapshot, ...(await getCollectionStatus(snapshot.snapshotId)) }; }
        catch (error) { return { ...snapshot, status: error instanceof BrightDataError && !error.retryable ? "failed" as const : "running" as const }; }
      }));
      job.collectionStatuses = outcomes.map(({ platform, status }) => ({ platform, status }));
      if (outcomes.some(item => item.status === "starting" || item.status === "running")) {
        if (Date.now() - job.createdAt > 10 * 60_000) throw new Error("Collection timed out.");
        return NextResponse.json({ status: "pending", jobs: job.collectionStatuses, message: "Collecting public profile information." });
      }
      const downloads = await Promise.allSettled(outcomes.filter(item => item.status === "ready").map(async snapshot => {
        const rows = await downloadCollection(snapshot.snapshotId);
        const url = job!.profileUrl.split("\n").find(value => value.includes(snapshot.platform === "x" ? "x.com/" : snapshot.platform + ".com/"));
        return normalizeBrightDataRows(snapshot.platform, rows).map(item => ({ ...item, profileUrl: url ?? item.profileUrl }));
      }));
      evidence = downloads.flatMap(item => item.status === "fulfilled" ? item.value : []);
      partial = evidence.length === 0 || outcomes.some(item => item.status === "failed") || downloads.some(item => item.status === "rejected") || snapshots.some(snapshot => !evidence!.some(item => item.platform === snapshot.platform));
      if (!evidence.length) throw new Error("No public evidence was returned.");
      active.cachedEvidence = evidence;
      active.cachedPartial = partial;
      active.groupIds ??= {};
    }
    job.processing = true;
    job.pipelineVersion = 2;
    job.status = "running";
    await saveGuestSocialJob(job);
    const grouped = await advanceGroupedReports(evidence, active.completedReports ?? [], async (sources, scope, previous) => {
      active.groupIds ??= {};
      const id = active.groupIds[scope] ??= randomUUID();
      await saveGuestSocialJob(active);
      return analyzeGuestSocialWithRag(sources, id, async message => { console.info("[analysis]", message); active.progressMessage = "Analyzing available information."; await saveGuestSocialJob(active); }, previous);
    }, { concurrency: 2, isReusable: hasCurrentSummary, save: async reports => {
      active.completedReports = reports; job!.providerRetries = 0; delete job!.rateLimitStartedAt;
      await saveGuestSocialJob(active);
    } });
    active.completedReports = grouped.reports;
    job.providerRetries = 0;
    job.processing = false;
    if (!grouped.complete) return NextResponse.json({ status: "pending", stage: "analyzing", jobs: job.collectionStatuses, retryAfterMs: 500, message: `Preparing report ${grouped.completedCount + 1} of ${grouped.groupCount}.` });
    const first = grouped.reports[0];
    job.result = { ...first, reports: grouped.reports, partial, jobs: job.collectionStatuses } as GuestSocialJob["result"];
    job.status = "complete";
    return NextResponse.json({ status: "complete", ...job.result });
  } catch (error) {
    console.error("[guest-social-status]", error instanceof Error ? error.message : "Unknown failure");
    if (job) {
      job.processing = false;
      if (error instanceof GroqProviderError && error.retryable && (error.status === 429 ? Date.now() - (job.rateLimitStartedAt ?? Date.now()) < 180000 : (job.providerRetries ?? 0) < 2)) {
        if (error.status === 429) job.rateLimitStartedAt ??= Date.now();
        else job.providerRetries = (job.providerRetries ?? 0) + 1;
        job.retryAfter = Date.now() + Math.max(1000, error.retryAfterMs || 30000);
        return NextResponse.json({ status: "pending", stage: "analyzing", message: "Analysis is temporarily busy. Your progress has been saved.", retryAfterMs: job.retryAfter - Date.now() });
      }
      job.status = "failed";
      job.error = publicError(error);
    }
    return NextResponse.json({ status: "failed", error: error instanceof DevGuestDisabledError ? "Not found." : publicError(error) }, { status: error instanceof DevGuestDisabledError ? 404 : error instanceof z.ZodError && !job ? 400 : 500 });
  } finally {
    if (release) { try { if (job) await saveGuestSocialJob(job); } finally { await release(); } }
  }
}
