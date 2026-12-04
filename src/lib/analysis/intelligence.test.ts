import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ generate: vi.fn(), plan: vi.fn(), report: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/groq", () => ({ generateGroqText: mocks.generate, GroqProviderError: class extends Error {} }));
import { cleanAnalyticalText, prepareEvidence, validateFindingEvidence } from "./evidence";
import { intelligenceReportSchema, reportFindings, type IntelligenceReport } from "./intelligence-schema";
import { buildIntelligenceCorpus } from "@/lib/rag/intelligence-corpus";
import { createIntelligenceReport, profileOverview } from "./intelligence-engine";
import type { Evidence } from "@/types/analysis";

const original = "We build educational software. #Education @studio @studio हिंदी में सीखें";
const source = { platform: "instagram" as const, sourceUrl: "https://instagram.com/p/example", text: original, profileUrl: "https://instagram.com/example", evidenceType: "post" as const };
const sources = () => prepareEvidence([source]);
function fixture(): IntelligenceReport {
  const evidence = sources();
  const finding = { title: "Educational software", explanation: "This post describes building educational software.", evidenceIds: [evidence[0].id!], confidence: "high" as const, evidenceStatus: "supported" as const, uncertainty: null, support: [{ evidenceId: evidence[0].id!, quote: "We build educational software.", explanation: "Directly describes the stated activity." }] };
  return { version: 2, profileOverview: profileOverview(evidence, 1), executiveSummary: { overview: { ...finding }, bullets: [] }, keyInsights: [{ ...finding }], publicPresenceAnalysis: [], positiveObservations: [], verificationPoints: [], crossPlatformConsistency: { status: "single-platform", comparisons: [] }, finalConclusion: { ...finding }, evidenceCoverage: { collectedItems: 1, uniqueItems: 1, indexedItems: 1, retrievedItems: 1, indexedChunks: 1, retrievedChunks: 1, suppliedCharacters: 0, categories: [] }, limitations: [] };
}
function generatedFixture(draft: IntelligenceReport) {
  const result = { limitations: draft.limitations, findings: reportFindings(draft).map(({ path, finding }) => ({ ...finding, support: finding.support.map(({ evidenceId, explanation }) => ({ evidenceId, quoteId: "Q1", explanation })), section: path === 'executiveSummary.overview' ? 'overview' : path.startsWith('executiveSummary.bullets.') ? 'bullet' : path.startsWith('keyInsights.') ? 'insight' : path.startsWith('publicPresenceAnalysis.') ? 'presence' : path.startsWith('positiveObservations.') ? 'positive' : path.startsWith('verificationPoints.') ? 'verify' : path.startsWith('crossPlatformConsistency.') ? 'cross' : 'conclusion', matchStatus: null })) };
  return { limitations: result.limitations, overview: result.findings.find(item => item.section === "overview"), conclusion: result.findings.find(item => item.section === "conclusion"), findings: result.findings.filter(item => !["overview", "conclusion"].includes(item.section)) };
}
const plan = { understanding: "Public software content", themes: ["education"], questions: [] };

describe("public intelligence evidence safeguards", () => {
  beforeEach(() => vi.clearAllMocks());
  it("refreshes only an outdated summary while preserving all other report sections", async () => {
    const draft = fixture();
    const wire = generatedFixture(draft);
    const summaryFinding = { ...wire.overview!, explanation: "The supplied post explicitly describes an educational software activity." };
    mocks.generate.mockResolvedValueOnce(JSON.stringify({ overview: summaryFinding, bullets: [summaryFinding] })).mockResolvedValueOnce(JSON.stringify({ assessments: [
      { findingPath: "executiveSummary.overview", verdict: "supported", reason: "Directly sourced." },
      { findingPath: "executiveSummary.bullets.0", verdict: "supported", reason: "Directly sourced." },
    ] }));
    const refreshed = await createIntelligenceReport(sources(), sources(), plan, structuredClone(draft.evidenceCoverage), [], undefined, undefined, undefined, draft);
    expect(refreshed.summaryVersion).toBe(3);
    expect(refreshed.executiveSummary.overview.explanation).toContain("explicitly describes");
    const { executiveSummary: _oldSummary, summaryVersion: _oldVersion, ...oldSections } = draft;
    const { executiveSummary: _newSummary, summaryVersion: _newVersion, ...newSections } = refreshed;
    expect(newSections).toEqual(oldSections);
    expect(mocks.generate.mock.calls[0][0]).toContain("100–150 words");
    expect(mocks.generate.mock.calls[1][0]).not.toContain("keyInsights.0");
  });
  it("cleans repeated mentions and hashtags without changing original multilingual evidence", () => {
    const evidence = sources();
    expect(evidence[0].text).toBe(original);
    expect(cleanAnalyticalText(original)).toBe("We build educational software. Education @studio हिंदी में सीखें");
  });
  it("deduplicates repeated URLs but preserves distinct posts with the same caption", () => {
    expect(prepareEvidence([source, source, { ...source, sourceUrl: "https://instagram.com/p/second" }])).toHaveLength(2);
  });
  it("isolates different profiles and rejects foreign evidence IDs", () => {
    const first = sources()[0];
    const other = prepareEvidence([{ ...source, sourceUrl: "https://instagram.com/p/other" }])[0];
    expect(first.id).not.toBe(other.id);
    expect(() => validateFindingEvidence({ ...fixture().keyInsights[0], evidenceIds: [other.id!] }, [first])).toThrow("outside this analysis");
  });
  it("rejects fabricated quotation text and unsupported confidence", () => {
    const finding = fixture().keyInsights[0];
    expect(() => validateFindingEvidence({ ...finding, support: [{ evidenceId: finding.evidenceIds[0], quote: "An invented university degree" }] }, sources())).toThrow("quotation");
    expect(() => validateFindingEvidence({ evidenceIds: [], support: [], confidence: "high" }, sources())).toThrow("missing");
    expect(() => validateFindingEvidence({ evidenceIds: [], support: [], confidence: "insufficient" }, sources())).not.toThrow();
  });
  it("enforces the new report schema and evidence confidence enum", () => {
    expect(intelligenceReportSchema.safeParse(fixture()).success).toBe(true);
    expect(intelligenceReportSchema.safeParse({ ...fixture(), finalConclusion: { ...fixture().finalConclusion, confidence: "trustworthy" } }).success).toBe(false);
    expect(intelligenceReportSchema.safeParse({ version: 2 }).success).toBe(false);
  });
  it("indexes all available posts within configured budgets, including short emoji captions", () => {
    const raw = Array.from({ length: 40 }, (_, index) => ({ ...source, sourceUrl: `https://instagram.com/p/${index}`, text: index ? "Public evidence" : "🦍" }));
    const corpus = buildIntelligenceCorpus(raw);
    expect(corpus.evidence).toHaveLength(40);
    expect(corpus.omittedItems).toBe(0);
    expect(corpus.chunks[0].content).toContain("🦍");
  });
  it("does not fabricate a profile name or follower count from post text", () => {
    expect(profileOverview(sources(), 1).profiles[0]).toMatchObject({ name: null, followers: null, isVerified: null });
  });
  it("withholds unsupported findings after the separate semantic audit", async () => {
    const draft = fixture();
    mocks.generate.mockResolvedValueOnce(JSON.stringify(generatedFixture(draft))).mockResolvedValueOnce(JSON.stringify({ assessments: reportFindings(draft).map(({ path }) => ({ findingPath: path, verdict: path === "keyInsights.0" ? "unsupported" : "supported", reason: "Checked against source" })) }));
    const report = await createIntelligenceReport(sources(), sources(), plan, draft.evidenceCoverage, []);
    expect(report.keyInsights).toHaveLength(0);
    expect(report.limitations.join(" ")).toContain("withheld");
    expect(mocks.generate).toHaveBeenCalledTimes(2);
  });
  it("fails closed if the audit omits a conclusion", async () => {
    const draft = fixture();
    mocks.generate.mockResolvedValueOnce(JSON.stringify(generatedFixture(draft))).mockResolvedValueOnce(JSON.stringify({ assessments: [] }));
    await expect(createIntelligenceReport(sources(), sources(), plan, draft.evidenceCoverage, [])).rejects.toThrow("incomplete");
  });
  it("resumes the audit from a validated draft without regenerating synthesis", async () => {
    const draft = fixture();
    const saved = new Map<string, unknown>();
    const checkpoint = { load: vi.fn(async (key: string) => saved.get(key)), save: vi.fn(async (key: string, value: unknown) => { saved.set(key, structuredClone(value)); }) };
    mocks.generate.mockResolvedValueOnce(JSON.stringify(generatedFixture(draft))).mockRejectedValueOnce(new Error("Temporary audit unavailability"));
    await expect(createIntelligenceReport(sources(), sources(), plan, draft.evidenceCoverage, [], undefined, checkpoint)).rejects.toThrow("Temporary audit");
    mocks.generate.mockResolvedValueOnce(JSON.stringify({ assessments: reportFindings(draft).map(({ path }) => ({ findingPath: path, verdict: "supported", reason: "Checked against original evidence" })) }));
    await expect(createIntelligenceReport(sources(), sources(), plan, draft.evidenceCoverage, [], undefined, checkpoint)).resolves.toMatchObject({ version: 2 });
    expect(mocks.generate).toHaveBeenCalledTimes(3);
    expect(mocks.generate.mock.calls[2][0]).toContain("Audit each finding");
    await expect(createIntelligenceReport(sources(), sources(), plan, draft.evidenceCoverage, [], undefined, checkpoint)).resolves.toMatchObject({ version: 2 });
    expect(mocks.generate).toHaveBeenCalledTimes(3);
  });
  it("retries malformed generation then fails without publishing a report", async () => {
    mocks.generate.mockResolvedValue("{not json}");
    await expect(createIntelligenceReport(sources(), sources(), plan, fixture().evidenceCoverage, [])).rejects.toThrow("source validation");
    expect(mocks.generate).toHaveBeenCalledTimes(2);
  });
  it("does not generate conclusions for empty retrieval", async () => {
    await expect(createIntelligenceReport([], [] as Evidence[], plan, fixture().evidenceCoverage, [])).rejects.toThrow("No relevant");
    expect(mocks.generate).not.toHaveBeenCalled();
  });
});
