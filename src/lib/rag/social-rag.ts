import "server-only";
import type { Evidence } from "@/types/analysis";
import { analyzeIntelligence } from "./intelligence-flow";
import { authenticatedIntelligenceIndex } from "./intelligence-index";

/** Index public evidence, retrieve relevant chunks, and analyze only those chunks. */
export async function analyzeSocialWithRag(userId: string, analysisId: string, token: string, evidence: Evidence[]) {
  return analyzeIntelligence(evidence, authenticatedIntelligenceIndex(userId, analysisId, token));
}
