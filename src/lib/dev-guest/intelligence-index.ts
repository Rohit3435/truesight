import "server-only";
import { writeGuestObject, readGuestObject } from "./storage";
import { storeGuestChunks, retrieveGuestChunks } from "@/lib/rag/guest-retrieval";
import type { IntelligenceIndex } from "@/lib/rag/intelligence-flow";

export function guestIntelligenceIndex(analysisId: string): IntelligenceIndex {
  return {
    checkpoint: {
      load: key => readGuestObject(`intelligence/${analysisId}/checkpoints/${key}.json`),
      save: (key, value) => writeGuestObject(`intelligence/${analysisId}/checkpoints/${key}.json`, value),
    },
    store: chunks => storeGuestChunks(analysisId, chunks.map(chunk => ({ document_id: chunk.evidenceId, document_type: "social", platform: chunk.platform, source_url: chunk.sourceUrl, chunk_index: chunk.chunkIndex, content: chunk.content }))),
    async search(question, count) {
      const matches = await retrieveGuestChunks(analysisId, question, "social", count);
      return matches.map(match => ({ evidenceId: match.documentId, content: match.content }));
    },
  };
}
