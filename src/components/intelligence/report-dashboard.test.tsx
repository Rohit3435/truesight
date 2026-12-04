import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { ReportDashboard } from "./report-dashboard";
import type { IntelligenceReport } from "@/lib/analysis/intelligence-schema";

describe("intelligence dashboard evidence presentation", () => {
  it("puts conclusions before sources and keeps originals collapsed with navigable citations", () => {
    const finding = { title: "Public project", explanation: "The source describes a project.", evidenceIds: ["E-test"], confidence: "medium" as const, evidenceStatus: "supported" as const, uncertainty: null, support: [{ evidenceId: "E-test", quote: "A public project", explanation: "Directly describes the project." }] };
    const report: IntelligenceReport = { version: 2, profileOverview: { profiles: [{ platform: "instagram", sourceUrl: "https://instagram.com/example", name: "Example", username: "example", photoUrl: null, biography: null, followers: null, following: null, totalPosts: null, isPrivate: false, isVerified: false }], analyzedAt: "2026-11-25T00:00:00Z", publicItemsAnalyzed: 1 }, executiveSummary: { overview: finding, bullets: [] }, keyInsights: [finding], publicPresenceAnalysis: [], positiveObservations: [], verificationPoints: [], crossPlatformConsistency: { status: "single-platform", comparisons: [] }, finalConclusion: finding, evidenceCoverage: { collectedItems: 1, uniqueItems: 1, indexedItems: 1, retrievedItems: 1, indexedChunks: 1, retrievedChunks: 1, suppliedCharacters: 16, categories: [] }, limitations: ["A limited public sample"] };
    const html = renderToStaticMarkup(createElement(ReportDashboard, { report, evidence: [{ id: "E-test", platform: "instagram", sourceUrl: "https://instagram.com/p/example", text: "A public project. Full original caption #unchanged" }] }));
    expect(html.indexOf('id="summary"')).toBeLessThan(html.indexOf('id="evidence"'));
    expect(html).toContain('href="#evidence-E-test"');
    expect(html).toContain('id="evidence-E-test"');
    expect(html).toContain("View Original Evidence");
    expect(html).toContain("Full original caption #unchanged");
    expect(html).not.toContain("<details open");
    expect(html).toContain("Unavailable");
    expect(html).not.toContain("trustworthiness score");
  });
});
