import "server-only";
import type { Evidence } from "@/types/analysis";
import { buildIntelligenceCorpus, type IntelligenceChunk } from "./intelligence-corpus";
import { planIntelligence } from "@/lib/analysis/intelligence-plan";
import { createIntelligenceReport } from "@/lib/analysis/intelligence-engine";
import { intelligenceConfig } from "@/lib/analysis/intelligence-config";
import type { GroupReport } from "@/lib/analysis/social-groups";

export interface IntelligenceIndex {
  checkpoint?: { load(key: string): Promise<unknown>; save(key: string, value: unknown): Promise<void> };
  store(chunks: IntelligenceChunk[]): Promise<void>;
  search(question: string, count: number): Promise<Array<{ evidenceId: string; content: string }>>;
}

/** Shared orchestration keeps guest and authenticated analysis behavior consistent. */
export async function analyzeIntelligence(raw: Evidence[], index: IntelligenceIndex, progress?: (message: string) => Promise<void>, previous?: GroupReport) {
  const started = performance.now();
  const corpus = buildIntelligenceCorpus(raw);
  if (!corpus.chunks.length) throw new Error("No usable public evidence is available. No report was generated.");
  await progress?.("Understanding profile metadata, recurring themes and public content.");
  const plan = await planIntelligence(corpus.evidence);
  await progress?.("Organizing available information.");
  // Summary refreshes reuse the existing corpus instead of replacing its chunks.
  if (!previous) await index.store(corpus.chunks);
  const config = intelligenceConfig();
  await progress?.("Retrieving relevant evidence for category-specific analytical questions.");
  let searches = await Promise.all(plan.questions.map(async ({ category, question }) => ({ category, question, matches: await index.search(question, config.retrievalPerCategory) })));
  const summarySourceIds = new Set(corpus.evidence.map(item => item.id));
  if (previous) searches = searches.map(search => ({ ...search, matches: search.matches.filter(match => summarySourceIds.has(match.evidenceId)) }));
  let candidates = searches.flatMap(search => search.matches);
  if (!candidates.length) {
    // Search actual source vocabulary for multilingual/short corpora, still via SQL.
    const literalQueries = previous ? corpus.evidence.slice(0, 12).map(item => item.id!) : corpus.chunks.slice(0, 12).map(chunk => chunk.content.slice(0, 200));
    candidates = (await Promise.all(literalQueries.map(query => index.search(query, 2)))).flat();
    if (previous && !candidates.length) {
      // Older reports may predate text indexing; seed only when no stored source matches.
      await index.store(corpus.chunks);
      candidates = (await Promise.all(literalQueries.map(query => index.search(query, 2)))).flat();
    }
    if (previous) candidates = candidates.filter(match => summarySourceIds.has(match.evidenceId));
    searches[0].matches = candidates;
  }
  if (!candidates.length) throw new Error("No relevant public evidence was retrieved.");
  const initialAllowed = new Set(corpus.evidence.map(item => item.id));
  if (candidates.some(match => !initialAllowed.has(match.evidenceId))) throw new Error("Retrieved evidence did not belong to this profile analysis.");
  const allowed = new Set(corpus.evidence.map((item) => item.id));
  if (searches.some((search) => search.matches.some((match) => !allowed.has(match.evidenceId)))) throw new Error("Retrieved evidence did not belong to this profile analysis.");
  const ids = new Set(searches.flatMap((search) => search.matches.map((match) => match.evidenceId)));
  // Always supply available profile metadata alongside category retrieval, with its genuine ID.
  for (const item of corpus.evidence) if (item.evidenceType === "profile") ids.add(item.id!);
  // SQL already ranks matches. Round-robin categories preserve platform/topic coverage.
  const ranking = new Map<string, number>();
  for (const match of searches.flatMap(search => search.matches)) if (!ranking.has(match.evidenceId)) ranking.set(match.evidenceId, ranking.size);
  const evidence = corpus.evidence.filter(item => ids.has(item.id!)).sort((a, b) => (ranking.get(a.id!) ?? 100) - (ranking.get(b.id!) ?? 100));
  if (!evidence.length) throw new Error("No relevant public evidence was retrieved.");
  const sampling = [
    `Reviewed ${evidence.length} source items selected from ${corpus.uniqueCount} unique public items. This report covers only the available sample.`,
    ...(corpus.omittedItems || corpus.omittedChunks ? [`Some collected information was omitted to keep the report focused and within its length limits.`] : []),
  ];
  const coverage = { collectedItems: corpus.rawCount, uniqueItems: corpus.uniqueCount, indexedItems: corpus.evidence.length, retrievedItems: evidence.length, indexedChunks: corpus.chunks.length, retrievedChunks: searches.reduce((sum, search) => sum + search.matches.length, 0), suppliedCharacters: 0, categories: searches.map(({ category, question, matches }) => ({ category, question, evidenceIds: [...new Set(matches.map((match) => match.evidenceId))] })) };
  await progress?.("Synthesizing the intelligence report and checking original-source citations.");
  const retrievalMs = Math.round(performance.now() - started);
  const report = await createIntelligenceReport(evidence, corpus.evidence, plan, coverage, sampling, progress, index.checkpoint, searches.flatMap(search => search.matches), previous?.report);
  console.info("[analysis-timing]", { retrievalMs, totalMs: Math.round(performance.now() - started), sourceCount: evidence.length });
  return { report, evidence: previous ? [...new Map([...previous.evidence, ...evidence].map(item => [item.id, item])).values()] : evidence };
}
