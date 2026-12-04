import type { Evidence, SocialPlatform } from "@/types/analysis";
import type { IntelligenceReport } from "./intelligence-schema";
import { identityGroups } from "./identity";

export type GroupReport = { platforms: SocialPlatform[]; identityStatus: "probable" | "separate"; report: IntelligenceReport; evidence: Evidence[]; partial?: boolean };
export type GroupProgress = { completedReports?: GroupReport[] };

/** Bounded parallel groups; successful reports are checkpointed even if another is throttled. */
export async function advanceGroupedReports(
  evidence: Evidence[], completed: GroupReport[],
  analyze: (sources: Evidence[], scope: string) => Promise<{ report: IntelligenceReport; evidence: Evidence[] }>,
  options: { concurrency?: number; save?: (reports: GroupReport[]) => Promise<void> } = {},
) {
  const groups = identityGroups(evidence);
  const groupKey = (platforms: SocialPlatform[]) => [...platforms].sort().join("+");
  const reports = completed.filter(report => groups.some(group => groupKey(group) === groupKey(report.platforms)));
  const pending = groups.filter(group => !reports.some(report => groupKey(report.platforms) === groupKey(group))).slice(0, Math.min(3, Math.max(1, options.concurrency ?? 1)));
  const outcomes = await Promise.allSettled(pending.map(async group => {
    const result = await analyze(evidence.filter(item => group.includes(item.platform)), groupKey(group));
    return { ...result, platforms: group, identityStatus: group.length > 1 ? "probable" as const : "separate" as const };
  }));
  for (const outcome of outcomes) if (outcome.status === "fulfilled") reports.push(outcome.value);
  if (reports.length !== completed.length) await options.save?.(reports);
  const failure = outcomes.find(outcome => outcome.status === "rejected");
  if (failure?.status === "rejected") throw failure.reason;
  return { reports, complete: reports.length === groups.length, groupCount: groups.length };
}
