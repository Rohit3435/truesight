import "server-only";
import { analyzeResumeAgainstJob } from "@/lib/analysis/resume-analysis";
import { ingestDocuments } from "./storage";
import { retrieveChunks, type RetrievedChunk } from "./retrieval";

/** Uses retrieved JD requirements to find supporting resume evidence. */
export async function analyzeResumeWithRag(userId: string, analysisId: string, token: string,
  resume: string, jobDescription: string) {
  if (resume.length > 13_000 || jobDescription.length > 13_000) {
    throw new Error("Extracted text is too long. Use a shorter resume and job description (13,000 characters each).");
  }
  await ingestDocuments(userId, analysisId, [
    { documentId: "resume", documentType: "resume", platform: "resume", sourceUrl: null, text: resume },
    { documentId: "job-description", documentType: "job-description", platform: "job-description", sourceUrl: null, text: jobDescription },
  ]);
  const jobChunks = await retrieveChunks(token, analysisId,
    "Job description required skills, qualifications, responsibilities, preferred qualifications and experience", "job-description", 12);
  if (!jobChunks.length) throw new Error("No relevant job requirements were retrieved.");
  const resumeSearches = await Promise.all([
    retrieveChunks(token, analysisId, "Resume demonstrated skills, projects, education, certifications and work experience", "resume", 12),
    retrieveChunks(token, analysisId, jobChunks.map((chunk) => chunk.content).join(" ").slice(0, 2400), "resume", 12),
  ]);
  const resumeChunks = [...new Map(resumeSearches.flat().map((chunk) => [chunk.id, chunk])).values()].slice(0, 16);
  if (!resumeChunks.length) throw new Error("No relevant resume evidence was retrieved.");
  const context: RetrievedChunk[] = [...jobChunks, ...resumeChunks];
  return analyzeResumeAgainstJob(context);
}
