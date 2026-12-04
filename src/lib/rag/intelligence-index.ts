import "server-only";
import { getOwnedJob, updateOwnedJob } from "@/lib/jobs/repository";
import { getSupabaseAdmin } from "./supabase";
import { retrieveChunks } from "./retrieval";
import type { IntelligenceIndex } from "./intelligence-flow";

const checkpointWrites = new Map<string, Promise<void>>();

/** Uses Supabase full-text columns, ownership filters and a security-invoker RPC. */
export function authenticatedIntelligenceIndex(userId: string, analysisId: string, token: string, scopeKey = "default"): IntelligenceIndex {
  return {
    checkpoint: {
      async load(key) {
        const job = await getOwnedJob(userId, analysisId);
        return job.result?.checkpoints?.[scopeKey]?.[key];
      },
      async save(key, value) {
        const previous = checkpointWrites.get(analysisId) ?? Promise.resolve();
        const write = previous.catch(() => {}).then(async () => {
          const job = await getOwnedJob(userId, analysisId);
          await updateOwnedJob(userId, analysisId, { result: { ...job.result, checkpoints: { ...job.result?.checkpoints, [scopeKey]: { ...job.result?.checkpoints?.[scopeKey], [key]: value } } } });
        });
        checkpointWrites.set(analysisId, write);
        try { await write; } finally { if (checkpointWrites.get(analysisId) === write) checkpointWrites.delete(analysisId); }
      },
    },
    async store(chunks) {
      await getOwnedJob(userId, analysisId);
      const db = getSupabaseAdmin();
      const previous = await db.from("document_chunks").select("document_id,chunk_index,content")
        .eq("user_id", userId).eq("analysis_id", analysisId).eq("scope_key", scopeKey);
      if (previous.error) throw new Error("Could not check this analysis's existing evidence index.");
      const existing = new Map((previous.data ?? []).map((row) => [`${row.document_id}:${row.chunk_index}`, row.content]));
      if (existing.size === chunks.length && chunks.every((chunk) => existing.get(`${chunk.evidenceId}:${chunk.chunkIndex}`) === chunk.content)) return;
      const deletion = await db.from("document_chunks").delete().eq("user_id", userId).eq("analysis_id", analysisId).eq("scope_key", scopeKey);
      if (deletion.error) throw new Error("Could not prepare analysis evidence storage.");
      const insertion = await db.from("document_chunks").insert(chunks.map((chunk) => ({ user_id: userId, analysis_id: analysisId, scope_key: scopeKey, document_id: chunk.evidenceId, document_type: "social", platform: chunk.platform, source_url: chunk.sourceUrl, chunk_index: chunk.chunkIndex, content: chunk.content })));
      if (insertion.error) throw new Error("Could not store this analysis's evidence.");
    },
    async search(question, count) {
      const matches = await retrieveChunks(token, analysisId, question, "social", count, scopeKey);
      return matches.map((match) => {
        const evidenceId = /^\[(E-[a-f0-9]+)\]/.exec(match.content)?.[1];
        if (!evidenceId) throw new Error("Retrieved source metadata is missing an evidence ID.");
        return { evidenceId, content: match.content };
      });
    },
  };
}
