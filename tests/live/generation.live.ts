import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { analyzeResumeAgainstJob } from "@/lib/analysis/resume-analysis";

it("validates a real Groq resume response, required fields and citations with synthetic excerpts", async () => {
  if (process.env.TRUESIGHT_GENERATION_TEST !== "1") throw new Error("Explicit TRUESIGHT_GENERATION_TEST=1 opt-in is required.");
  const report = await analyzeResumeAgainstJob([
    { id: "synthetic-jd", documentType: "job-description", content: "SYNTHETIC vacancy: TypeScript and React are required. Python is preferred.", platform: "job-description", sourceUrl: null, chunkIndex: 0, similarity: 1 },
    { id: "synthetic-cv", documentType: "resume", content: "SYNTHETIC candidate: Built TypeScript and React web dashboards. No Python project is documented.", platform: "resume", sourceUrl: null, chunkIndex: 0, similarity: 1 },
  ]);
  expect(report.matchingSkills).toBeInstanceOf(Array);
  expect(report.missingOrUnprovenSkills).toBeInstanceOf(Array);
  expect(report.experienceAlignment).toEqual(expect.any(String));
  expect(report.requirementsComparison.length).toBeGreaterThan(0);
  expect(report.requirementsComparison.every(item => item.citations.includes(0))).toBe(true);
  expect(report.matchPercentage).toBeGreaterThanOrEqual(0);
  expect(report.matchPercentage).toBeLessThanOrEqual(100);
}, 60000);
