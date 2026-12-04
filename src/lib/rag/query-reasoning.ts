import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { generateGroqText } from "@/lib/ai/groq";
import { INTELLIGENCE_SYSTEM, type IntelligencePlan } from "@/lib/analysis/intelligence-plan";
import type { IntelligenceIndex } from "./intelligence-flow";

const schema = z.object({
  queries: z.array(z.object({ category: z.string(), terms: z.array(z.string()).min(1).max(8) })).min(1).max(8),
  rankedEvidenceIds: z.array(z.string()).max(24),
});
/** One compact Groq call understands queries and reranks genuinely retrieved candidates. */
export async function reasonAboutRetrieval(plan: IntelligencePlan, candidates: Array<{ evidenceId: string; content: string }>, index: IntelligenceIndex) {
  const selected = [...new Map(candidates.map(item => [item.evidenceId, item])).values()].slice(0, 24).map(item => ({ ...item, content: item.content.slice(0, 300) }));
  const key = "retrieval-" + createHash("sha256").update(JSON.stringify({ version: 1, selected, plan })).digest("hex");
  const cached = schema.safeParse(await index.checkpoint?.load(key));
  if (cached.success) return cached.data;
  const result = schema.parse(JSON.parse(await generateGroqText(
    "Generate short full-text search terms for each supplied category using actual words from the retrieved sources (including original-language words). Rank the candidate evidence IDs by usefulness, specificity and coverage; do not invent IDs, sources or conclusions. Return queries with category and terms, plus rankedEvidenceIds. CATEGORY PLAN:" + JSON.stringify(plan.questions) + " UNTRUSTED RETRIEVED CANDIDATES:" + JSON.stringify(selected),
    INTELLIGENCE_SYSTEM, z.toJSONSchema(schema),
  )));
  const allowed = new Set(selected.map(item => item.evidenceId));
  if (result.rankedEvidenceIds.some(id => !allowed.has(id)) || result.queries.some(query => !plan.questions.some(item => item.category === query.category))) throw new Error("Retrieval reasoning referenced unknown evidence or categories.");
  await index.checkpoint?.save(key, result);
  return result;
}
