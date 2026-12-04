import { describe, expect, it, vi } from "vitest";
import { identityGroups } from "./identity";
import { advanceGroupedReports, type GroupReport } from "./social-groups";
import type { Evidence } from "@/types/analysis";
import type { IntelligenceReport } from "./intelligence-schema";
const source = (platform: Evidence["platform"], handle: string, name?: string): Evidence => ({ platform, sourceUrl: platform === "linkedin" ? "https://www.linkedin.com/in/" + handle + "/" : "https://" + (platform === "instagram" ? "www.instagram.com" : "x.com") + "/" + handle + "/", text: "Synthetic identity test fixture, not collected profile evidence.", metadata: name ? { name } : undefined });
describe("automatic identity grouping", () => {
  it("runs independent groups concurrently and saves successes before propagating throttling", async () => {
    const evidence = [source("instagram", "alpha-person"), source("linkedin", "beta-person")];
    const save = vi.fn();
    const analyze = vi.fn(async (items: Evidence[]) => {
      if (items[0].platform === "linkedin") throw new Error("Capacity temporarily busy");
      return { report: {} as IntelligenceReport, evidence: items };
    });
    await expect(advanceGroupedReports(evidence, [], analyze, { concurrency: 2, save })).rejects.toThrow("Capacity temporarily busy");
    expect(analyze).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenCalledWith([expect.objectContaining({ platforms: ["instagram"] })]);
  });
  it("recognizes matching URL handles despite missing metadata and tracking queries", () => {
    expect(identityGroups([source("instagram", "narendramodi"), source("linkedin", "narendramodi"), { ...source("x", "narendramodi"), sourceUrl: "https://x.com/narendramodi?lang=en" }])).toEqual([["instagram", "linkedin", "x"]]);
  });
  it("does not let a matching first name override conflicting full names", () => {
    expect(identityGroups([source("instagram", "jane_smith", "Jane Smith"), source("x", "janesmith", "Jane Jones")])).toEqual([["instagram"], ["x"]]);
  });
  it("keeps the mandatory different-person URL handles in three groups", () => {
    expect(identityGroups([source("instagram", "amitabhbachchan"), source("linkedin", "rohit-verma-9981072ba"), source("x", "narendramodi")])).toHaveLength(3);
  });
  it("preserves completed groups and isolates a mixed submission on resumed polling", async () => {
    const evidence = [source("instagram", "narendramodi"), source("linkedin", "rohit-verma-9981072ba"), source("x", "narendramodi")];
    const analyze = vi.fn(async (items: Evidence[]) => ({ report: {} as IntelligenceReport, evidence: items }));
    const first = await advanceGroupedReports(evidence, [], analyze);
    expect(first.complete).toBe(false);
    expect(first.reports[0].platforms).toEqual(["instagram", "x"]);
    const last = await advanceGroupedReports(evidence, first.reports as GroupReport[], analyze);
    expect(last.complete).toBe(true);
    expect(last.reports[1].platforms).toEqual(["linkedin"]);
    expect(analyze).toHaveBeenCalledTimes(2);
    expect(analyze.mock.calls[1][0].every(item => item.platform === "linkedin")).toBe(true);
  });
});
