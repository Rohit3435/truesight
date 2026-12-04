import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ plan: vi.fn(), report: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/analysis/intelligence-plan", () => ({ planIntelligence: mocks.plan }));
vi.mock("@/lib/analysis/intelligence-engine", () => ({ createIntelligenceReport: mocks.report }));
vi.mock("./query-reasoning", () => ({ reasonAboutRetrieval: async () => ({ queries: [], rankedEvidenceIds: [] }) }));
import { analyzeIntelligence } from "./intelligence-flow";
const evidence = [{ platform: "x" as const, sourceUrl: "https://x.com/example/status/1", text: "A public professional project" }];
describe("category-specific intelligence retrieval", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.plan.mockResolvedValue({ questions: [{ category: "professional", question: "What projects are explicitly described?" }, { category: "communication", question: "What communication patterns are visible?" }] }); });
  it("uses distinct questions and passes only analysis-owned original sources to synthesis", async () => {
    let id = "";
    const index = { store: vi.fn(async (chunks) => { id = chunks[0].evidenceId; }), search: vi.fn(async (_question: string, _count: number) => [{ evidenceId: id, content: "retrieved chunk" }]) };
    mocks.report.mockResolvedValue({ version: 2 });
    await analyzeIntelligence(evidence, index);
    expect(index.search.mock.calls.map((call) => call[0])).toEqual(["What projects are explicitly described?", "What communication patterns are visible?", "What projects are explicitly described?", "What communication patterns are visible?"]);
    expect(mocks.report.mock.calls[0][0][0].text).toBe(evidence[0].text);
    expect(mocks.report.mock.calls[0][3].categories).toHaveLength(2);
  });
  it("rejects a search result from another profile before synthesis", async () => {
    const index = { store: vi.fn(), search: vi.fn().mockResolvedValue([{ evidenceId: "foreign-profile", content: "wrong source" }]) };
    await expect(analyzeIntelligence(evidence, index)).rejects.toThrow("did not belong");
    expect(mocks.report).not.toHaveBeenCalled();
  });
  it("stops before provider calls if no usable public evidence exists", async () => {
    await expect(analyzeIntelligence([], { store: vi.fn(), search: vi.fn() })).rejects.toThrow("No usable");
    expect(mocks.plan).not.toHaveBeenCalled();
  });
});
