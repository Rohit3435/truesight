import { beforeEach, describe, expect, it, vi } from "vitest";
const generate = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/groq", () => ({ generateGroqText: generate }));
import { createSocialReport } from "./social-analysis";
import { analyzeResumeAgainstJob } from "./resume-analysis";
import type { RetrievedChunk } from "@/lib/rag/retrieval";
const chunks: RetrievedChunk[] = [
  { id: "cv", content: "Built TypeScript applications.", documentType: "resume", platform: "resume", sourceUrl: null, chunkIndex: 0, similarity: 1 },
  { id: "jd", content: "TypeScript is required.", documentType: "job-description", platform: "job-description", sourceUrl: null, chunkIndex: 0, similarity: 1 },
];
const resume = () => ({ matchingSkills: ["TypeScript"], missingOrUnprovenSkills: [], experienceAlignment: "Documented project.", requirementsComparison: [{ requirement: "TypeScript is required", evidence: "The resume documents a TypeScript project.", status: "matched", citations: [0, 1] }], recommendations: [], limitations: [] });
describe("Groq report contracts and citation checks", () => {
  beforeEach(() => generate.mockReset());
  it("validates legacy social reports without losing source indexes", async () => {
    generate.mockResolvedValue(JSON.stringify({ summary: "One public project", identityConclusion: "Unverified", limitations: [], findings: [{ title: "Project", assessment: "Publicly described", confidence: "low", evidence: [0] }] }));
    await expect(createSocialReport([{ platform: "x", sourceUrl: "https://x.com/example", text: "A public project." }])).resolves.toMatchObject({ findings: [{ evidence: [0] }] });
  });
  it("rejects social citations outside the supplied evidence", async () => {
    generate.mockResolvedValue(JSON.stringify({ summary: "Claim", identityConclusion: "Unverified", limitations: [], findings: [{ title: "Claim", assessment: "Unknown", confidence: "low", evidence: [3] }] }));
    await expect(createSocialReport([{ platform: "x", sourceUrl: "https://x.com/example", text: "Project." }])).rejects.toThrow("not supplied");
  });
  it("requires all recurrent resume fields and computes the percentage in code", async () => {
    generate.mockResolvedValue(JSON.stringify(resume()));
    await expect(analyzeResumeAgainstJob(chunks)).resolves.toMatchObject({ matchPercentage: 100, matchingSkills: ["TypeScript"], experienceAlignment: "Documented project." });
    expect(generate.mock.calls[0][0]).toContain("missingOrUnprovenSkills");
  });
  it("rejects a positive match citing only a job description", async () => {
    const draft = resume(); draft.requirementsComparison[0].citations = [1];
    generate.mockResolvedValue(JSON.stringify(draft));
    await expect(analyzeResumeAgainstJob(chunks)).rejects.toThrow("invalid citations");
  });
  it("does not manufacture missing required fields after bounded retries", async () => {
    generate.mockResolvedValue('{"requirementsComparison":[]}');
    await expect(analyzeResumeAgainstJob(chunks)).rejects.toThrow();
    expect(generate).toHaveBeenCalledTimes(2);
  });
});
