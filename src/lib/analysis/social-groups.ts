import type { Evidence, SocialPlatform } from "@/types/analysis";
import type { IntelligenceReport } from "./intelligence-schema";
import { identityGroups } from "./identity";
import { PROFILE_SUMMARY_VERSION } from "./intelligence-schema";

export type GroupReport = { platforms: SocialPlatform[]; identityStatus: "probable" | "separate"; report: IntelligenceReport; evidence: Evidence[]; partial?: boolean };
export type GroupProgress = { completedReports?: GroupReport[] };

export function cachedGroupReports(result: { reports?: GroupReport[]; report?: unknown; evidence?: Evidence[]; partial?: boolean } | undefined): GroupReport[] {
  if (result?.reports?.length) return result.reports;
  if (!result?.report || typeof result.report !== "object" || !("version" in result.report) || !result.evidence) return [];
  const platforms = [...new Set(result.evidence.map(item => item.platform))];
  return [{ report: result.report as IntelligenceReport, evidence: result.evidence, platforms, identityStatus: platforms.length > 1 ? "probable" : "separate", partial: result.partial }];
}
export const hasCurrentSummary = (group: GroupReport) => group.report.summaryVersion === PROFILE_SUMMARY_VERSION;

/** Bounded parallel groups; successful reports are checkpointed even if another is throttled. */
export async function advanceGroupedReports(
  evidence: Evidence[], completed: GroupReport[],
  analyze: (sources: Evidence[], scope: string, previous?: GroupReport) => Promise<{ report: IntelligenceReport; evidence: Evidence[] }>,
  options: { concurrency?: number; save?: (reports: GroupReport[]) => Promise<void>; isReusable?: (report: GroupReport) => boolean } = {},
) {
  const groups = identityGroups(evidence);
  const groupKey = (platforms: SocialPlatform[]) => [...platforms].sort().join("+");
  const reports = completed.filter(report => groups.some(group => groupKey(group) === groupKey(report.platforms)));
  const reusable = (report: GroupReport) => options.isReusable?.(report) ?? true;
  const pending = groups.filter(group => !reports.some(report => groupKey(report.platforms) === groupKey(group) && reusable(report))).slice(0, Math.min(3, Math.max(1, options.concurrency ?? 1)));
  const outcomes = await Promise.allSettled(pending.map(async group => {
    const result = await analyze(evidence.filter(item => group.includes(item.platform)), groupKey(group), completed.find(report => groupKey(report.platforms) === groupKey(group)));
    return { ...result, platforms: group, identityStatus: group.length > 1 ? "probable" as const : "separate" as const };
  }));
  for (const outcome of outcomes) if (outcome.status === "fulfilled") {
    const existing = reports.findIndex(report => groupKey(report.platforms) === groupKey(outcome.value.platforms));
    if (existing >= 0) reports[existing] = outcome.value;
    else reports.push(outcome.value);
  }
  if (outcomes.some(outcome => outcome.status === "fulfilled")) await options.save?.(reports);
  const failure = outcomes.find(outcome => outcome.status === "rejected");
  if (failure?.status === "rejected") throw failure.reason;
  const completedCount = reports.filter(reusable).length;
  return { reports, complete: completedCount === groups.length, groupCount: groups.length, completedCount };
}
