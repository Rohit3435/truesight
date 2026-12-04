import type { Evidence, SocialPlatform } from "@/types/analysis";
import type { IntelligenceReport } from "./intelligence-schema";
import { identityGroups } from "./identity";

export type GroupReport = { platforms: SocialPlatform[]; identityStatus: "probable" | "separate"; report: IntelligenceReport; evidence: Evidence[]; partial?: boolean };
export type GroupProgress = { completedReports?: GroupReport[] };

/** Advance one group per poll. Completed groups survive retries; no evidence crosses a group. */
export async function advanceGroupedReports(
  evidence: Evidence[], completed: GroupReport[],
  analyze: (sources: Evidence[], scope: string) => Promise<{ report: IntelligenceReport; evidence: Evidence[] }>,
) {
  const groups = identityGroups(evidence);
  const groupKey = (platforms: SocialPlatform[]) => [...platforms].sort().join("+");
  const reports = completed.filter(report => groups.some(group => groupKey(group) === groupKey(report.platforms)));
  const next = groups.find(group => !reports.some(report => groupKey(report.platforms) === groupKey(group)));
  if (next) {
    const sources = evidence.filter(item => next.includes(item.platform));
    const result = await analyze(sources, groupKey(next));
    reports.push({ ...result, platforms: next, identityStatus: next.length > 1 ? "probable" : "separate" });
  }
  return { reports, complete: reports.length === groups.length, groupCount: groups.length };
}
