import { NextResponse } from "next/server";
import { z } from "zod";
import { BrightDataError, downloadCollection, getCollectionStatus } from "@/lib/brightdata/client";
import { normalizeBrightDataRows } from "@/lib/brightdata/normalize";
import { analyzeIntelligence } from "@/lib/rag/intelligence-flow";
import { authenticatedIntelligenceIndex } from "@/lib/rag/intelligence-index";
import { AuthenticationError, requireAuthenticatedUser } from "@/lib/supabase/auth";
import { claimAnalysis, getOwnedJob, updateOwnedJob } from "@/lib/jobs/repository";
import type { Evidence, SocialPlatform } from "@/types/analysis";
import { GroqProviderError } from "@/lib/ai/groq";
import { advanceGroupedReports, cachedGroupReports, hasCurrentSummary, type GroupReport } from "@/lib/analysis/social-groups";
import { publicError } from "@/lib/http/public-error";

export const maxDuration = 300;
const requestSchema = z.object({ jobId: z.string().uuid() });
type Snapshot = { snapshotId: string; platform: SocialPlatform; profileUrl?: string };

export async function POST(request: Request) {
  let lease: { userId: string; jobId: string } | undefined;
  try {
    const user = await requireAuthenticatedUser(request);
    const { jobId } = requestSchema.parse(await request.json());
    let job = await getOwnedJob(user.id, jobId);
    if (job.status === "completed" && job.result && cachedGroupReports(job.result).some(group => !hasCurrentSummary(group))) {
      const reports = cachedGroupReports(job.result);
      await updateOwnedJob(user.id, jobId, { status: "pending", result: { ...job.result, completedReports: reports, cachedEvidence: job.result.cachedEvidence ?? reports.flatMap(group => group.evidence) } });
      job = await getOwnedJob(user.id, jobId);
    }
    if (job.status === "completed" && job.result) return NextResponse.json({ status: "complete", ...job.result });
    if (job.status === "failed" && job.result?.cachedEvidence?.length && job.result?.pipelineVersion !== 2) {
      await updateOwnedJob(user.id, jobId, { status: "pending", error_message: null, result: { ...job.result, pipelineVersion: 2, providerRetries: 0, retryAfter: 0, rateLimitStartedAt: undefined } });
      job = await getOwnedJob(user.id, jobId);
    }
    if (job.status === "failed") return NextResponse.json({ status: "failed", error: publicError(new Error(job.error_message)) });
    if (job.result?.retryAfter > Date.now()) return NextResponse.json({ status: "pending", stage: "analyzing", message: "Analysis is temporarily busy. Your progress has been saved.", retryAfterMs: job.result.retryAfter - Date.now() });
    if (!await claimAnalysis(user.id, jobId)) return NextResponse.json({ status: "pending", stage: "analyzing", message: "Preparing your report." });
    lease = { userId: user.id, jobId };
    job = await getOwnedJob(user.id, jobId);
    let evidence = job.result?.cachedEvidence as Evidence[] | undefined;
    let publicJobs = job.result?.jobs;
    let partial = job.result?.partial ?? false;
    if (!evidence) {
      const snapshots = job.provider_snapshots as Snapshot[];
      const outcomes = await Promise.all(snapshots.map(async snapshot => {
        try { return { ...snapshot, ...(await getCollectionStatus(snapshot.snapshotId)) }; }
        catch (error) { return { ...snapshot, status: error instanceof BrightDataError && !error.retryable ? "failed" as const : "running" as const }; }
      }));
      publicJobs = outcomes.map(({ platform, status }) => ({ platform, status }));
      if (outcomes.some(item => item.status === "starting" || item.status === "running")) {
        if (Date.now() - Date.parse(job.created_at) > 15 * 60_000) throw new Error("Collection timed out.");
        return NextResponse.json({ status: "pending", jobs: publicJobs, message: "Collecting public profile information." });
      }
      const downloads = await Promise.allSettled(outcomes.filter(item => item.status === "ready").map(async snapshot => normalizeBrightDataRows(snapshot.platform, await downloadCollection(snapshot.snapshotId)).map(item => ({ ...item, profileUrl: snapshot.profileUrl ?? item.profileUrl }))));
      evidence = downloads.flatMap(item => item.status === "fulfilled" ? item.value : []);
      if (!evidence.length) throw new Error("No public evidence was returned.");
      partial = outcomes.some(item => item.status === "failed") || downloads.some(item => item.status === "rejected") || snapshots.some(snapshot => !evidence!.some(item => item.platform === snapshot.platform));
      await updateOwnedJob(user.id, jobId, { result: { ...job.result, cachedEvidence: evidence, jobs: publicJobs, partial } });
    }
    const token = request.headers.get("authorization")!.replace(/^Bearer\s+/i, "");
    const grouped = await advanceGroupedReports(evidence, (job.result?.completedReports ?? []) as GroupReport[], (sources, scope, previous) => analyzeIntelligence(sources, authenticatedIntelligenceIndex(user.id, jobId, token, scope), undefined, previous), { concurrency: 2, isReusable: hasCurrentSummary, save: async reports => {
      const latest = await getOwnedJob(user.id, jobId);
      await updateOwnedJob(user.id, jobId, { result: { ...latest.result, pipelineVersion: 2, completedReports: reports, providerRetries: 0, rateLimitStartedAt: undefined } });
    } });
    const fresh = await getOwnedJob(user.id, jobId);
    if (!grouped.complete) {
      await updateOwnedJob(user.id, jobId, { result: { ...fresh.result, completedReports: grouped.reports } });
      return NextResponse.json({ status: "pending", stage: "analyzing", jobs: publicJobs, retryAfterMs: 500, message: `Preparing report ${grouped.completedCount + 1} of ${grouped.groupCount}.` });
    }
    const result = { ...grouped.reports[0], reports: grouped.reports, partial, jobs: publicJobs };
    await updateOwnedJob(user.id, jobId, { status: "completed", result });
    return NextResponse.json({ status: "complete", ...result });
  } catch (error) {
    console.error("[social-status]", error instanceof Error ? error.message : "Unknown failure");
    if (lease) {
      const fresh = await getOwnedJob(lease.userId, lease.jobId);
      if (error instanceof GroqProviderError && error.retryable && (error.status === 429 ? Date.now() - (fresh.result?.rateLimitStartedAt ?? Date.now()) < 180000 : (fresh.result?.providerRetries ?? 0) < 2)) {
        const retryAfterMs = Math.max(1000, error.retryAfterMs || 30000);
        await updateOwnedJob(lease.userId, lease.jobId, { result: { ...fresh.result, retryAfter: Date.now() + retryAfterMs, rateLimitStartedAt: error.status === 429 ? fresh.result?.rateLimitStartedAt ?? Date.now() : fresh.result?.rateLimitStartedAt, providerRetries: (fresh.result?.providerRetries ?? 0) + (error.status === 429 ? 0 : 1), pipelineVersion: 2 } });
        return NextResponse.json({ status: "pending", stage: "analyzing", message: "Analysis is temporarily busy. Your progress has been saved.", retryAfterMs });
      }
      await updateOwnedJob(lease.userId, lease.jobId, { status: "failed", error_message: publicError(error) });
    }
    return NextResponse.json({ error: publicError(error) }, { status: error instanceof AuthenticationError ? 401 : error instanceof z.ZodError && !lease ? 400 : 500 });
  } finally {
    if (lease) await updateOwnedJob(lease.userId, lease.jobId, { rag_lease_until: null });
  }
}
