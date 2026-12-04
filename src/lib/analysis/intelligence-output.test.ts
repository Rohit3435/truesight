import { describe, expect, it } from "vitest";
import { assembleIntelligenceOutput, intelligenceOutputSchema } from "./intelligence-output";

const finding = { title: "Limited evidence", explanation: "No reliable conclusion is available.", evidenceIds: [], confidence: "insufficient" as const, evidenceStatus: "insufficient" as const, uncertainty: "More evidence is needed.", support: [], matchStatus: null };
const overview = { profiles: [], analyzedAt: "2026-11-25T00:00:00Z", publicItemsAnalyzed: 0 };
const coverage = { collectedItems: 0, uniqueItems: 0, indexedItems: 0, retrievedItems: 0, suppliedCharacters: 0, indexedChunks: 0, retrievedChunks: 0, categories: [] };
describe("compact Groq output assembly", () => {
  it("routes the compact wire output into the existing dashboard schema", () => {
    const generated = intelligenceOutputSchema.parse({ findings: [{ ...finding, section: "overview" }, { ...finding, section: "insight" }, { ...finding, section: "conclusion" }], limitations: ["Limited public sample"] });
    const report = assembleIntelligenceOutput(generated, overview, coverage, false);
    expect(report.version).toBe(2);
    expect(report.keyInsights).toHaveLength(1);
    expect(report.executiveSummary.overview.title).toBe(finding.title);
    expect(report.crossPlatformConsistency.status).toBe("single-platform");
  });
  it("rejects incomplete output instead of publishing a partial report", () => {
    expect(() => assembleIntelligenceOutput({ findings: [{ ...finding, section: "conclusion" }], limitations: [] }, overview, coverage, false)).toThrow("exactly one overview");
  });
  it("retains full server-side limits even when provider grammar bounds are simplified", () => {
    const findings = [{ ...finding, section: "overview" as const }, { ...finding, section: "conclusion" as const }, ...Array.from({ length: 7 }, () => ({ ...finding, section: "insight" as const }))];
    expect(() => assembleIntelligenceOutput({ findings, limitations: [] }, overview, coverage, false)).toThrow();
  });
});
