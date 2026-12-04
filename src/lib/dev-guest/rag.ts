import "server-only";
import { randomUUID } from "node:crypto";
import { analyzeResumeAgainstJob, type ResumeReport } from "@/lib/analysis/resume-analysis";
import { analyzeIntelligence } from "@/lib/rag/intelligence-flow";
import { guestIntelligenceIndex } from "./intelligence-index";
import { storeGuestChunks, retrieveGuestChunks } from "@/lib/rag/guest-retrieval";
import { chunkText } from "@/lib/rag/chunking";
import type { Evidence } from "@/types/analysis";
import type { GroupReport } from "@/lib/analysis/social-groups";

export async function analyzeGuestSocialWithRag(evidence: Evidence[], analysisId: string = randomUUID(), progress?: (message: string) => Promise<void>, previous?: GroupReport) {
  return analyzeIntelligence(evidence, guestIntelligenceIndex(analysisId), progress, previous);
}

export async function analyzeGuestResumeWithRag(resume: string, jobDescription: string): Promise<ResumeReport> {
  if (resume.length > 13_000 || jobDescription.length > 13_000) throw new Error("Use shorter documents (13,000 extracted characters each).");
  const jobId = randomUUID();
  await storeGuestChunks(jobId, [{ type: "resume" as const, text: resume }, { type: "job-description" as const, text: jobDescription }].flatMap(({ type, text }) => chunkText(text, 1200, 80).map((content, chunk_index) => ({ document_id: type, document_type: type, platform: type, source_url: null, chunk_index, content }))));
  const job = await retrieveGuestChunks(jobId, "required skills qualifications responsibilities experience education technologies projects", "job-description", 12);
  const supporting = await retrieveGuestChunks(jobId, job.map(chunk => chunk.content).join(" ").slice(0, 2000) + " skills projects education experience", "resume", 12);
  return analyzeResumeAgainstJob([...job, ...supporting]);
}
