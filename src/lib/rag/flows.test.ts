import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ ingest: vi.fn(), retrieve: vi.fn(), analyze: vi.fn(), index: vi.fn(), resumeReport: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("./storage", () => ({ ingestDocuments: mocks.ingest }));
vi.mock("./retrieval", () => ({ retrieveChunks: mocks.retrieve }));
vi.mock("./intelligence-flow", () => ({ analyzeIntelligence: mocks.analyze }));
vi.mock("./intelligence-index", () => ({ authenticatedIntelligenceIndex: mocks.index }));
vi.mock("@/lib/analysis/resume-analysis", () => ({ analyzeResumeAgainstJob: mocks.resumeReport }));
import { analyzeSocialWithRag } from "./social-rag";
import { analyzeResumeWithRag } from "./resume-rag";

describe("RAG flow wiring", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.ingest.mockResolvedValue(2); });
  it("binds all platforms to the authenticated user and analysis-scoped intelligence index", async () => {
    const sources = ["instagram", "linkedin", "x"].map((platform) => ({ platform: platform as "instagram" | "linkedin" | "x", sourceUrl: `https://${platform}.com/a`, text: `${platform} public evidence` }));
    const index = { store: vi.fn(), search: vi.fn() }; mocks.index.mockReturnValue(index);
    mocks.analyze.mockResolvedValue({ report: { version: 2 }, evidence: sources });
    await analyzeSocialWithRag("user-1", "job-1", "jwt", sources);
    expect(mocks.index).toHaveBeenCalledWith("user-1", "job-1", "jwt");
    expect(mocks.analyze).toHaveBeenCalledWith(sources, index);
  });
  it("propagates retrieval failures instead of fabricating a report", async () => {
    mocks.analyze.mockRejectedValue(new Error("No relevant public evidence"));
    await expect(analyzeSocialWithRag("user-1", "job-1", "jwt", [])).rejects.toThrow("No relevant");
  });
  it("preserves JD and resume retrieval before job-fit analysis", async () => {
    mocks.retrieve.mockImplementation(async (_token: string, _id: string, _query: string, type: string) => type === "resume" ? [{ id: "cv", content: "Built React apps", documentType: "resume" }] : [{ id: "jd", content: "Requires React", documentType: "job-description" }]);
    mocks.resumeReport.mockResolvedValue({ matchPercentage: 100 });
    await analyzeResumeWithRag("user-1", "job-1", "jwt", "Built React apps", "Requires React");
    expect(mocks.ingest.mock.calls[0][2]).toMatchObject([{ documentType: "resume" }, { documentType: "job-description" }]);
    expect(mocks.resumeReport).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: "jd" }), expect.objectContaining({ id: "cv" })]));
  });
});
