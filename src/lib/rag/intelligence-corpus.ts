import type { Evidence } from "@/types/analysis";
import { prepareEvidence } from "@/lib/analysis/evidence";
import { intelligenceConfig } from "@/lib/analysis/intelligence-config";
import { chunkText } from "./chunking";

export type IntelligenceChunk = { evidenceId: string; content: string; sourceUrl: string; platform: Evidence["platform"]; chunkIndex: number };
export function buildIntelligenceCorpus(raw: Evidence[]) {
  const config = intelligenceConfig();
  const unique = prepareEvidence(raw);
  const groups = [...new Set(unique.map((item) => `${item.platform}:${item.profileUrl ?? ""}`))].map((key) => unique.filter((item) => `${item.platform}:${item.profileUrl ?? ""}` === key));
  const selected: Evidence[] = [];
  for (let index = 0; selected.length < config.maxItems && groups.some((group) => group[index]); index++) for (const group of groups) { if (group[index] && selected.length < config.maxItems) selected.push(group[index]); }
  const candidates = selected.map((item) => { const text = item.text; const parts = chunkText(text, 1200, 80); return { item, chunks: parts.length ? parts : [text] }; });
  const chunks: IntelligenceChunk[] = [];
  for (let index = 0; chunks.length < config.maxChunks && candidates.some((entry) => entry.chunks[index]); index++) {
    for (const { item, chunks: parts } of candidates) {
      if (!parts[index] || chunks.length >= config.maxChunks) continue;
      chunks.push({ evidenceId: item.id!, content: `[${item.id}] ${item.platform} ${item.evidenceType ?? "post"}\n${parts[index]}`, sourceUrl: item.sourceUrl, platform: item.platform, chunkIndex: index });
    }
  }
  const indexedIds = new Set(chunks.map((chunk) => chunk.evidenceId));
  const evidence = selected.filter((item) => indexedIds.has(item.id!));
  return { rawCount: raw.length, uniqueCount: unique.length, evidence, chunks, omittedItems: unique.length - evidence.length, omittedChunks: candidates.reduce((sum, entry) => sum + entry.chunks.length, 0) - chunks.length };
}
