import "server-only";
import { getOwnedJob } from "@/lib/jobs/repository";
import { getSupabaseAdmin } from "@/lib/rag/supabase";
import { chunkText } from "./chunking";

export type SourceDocument = {
  documentId: string;
  documentType: "social" | "resume" | "job-description";
  platform: "instagram" | "linkedin" | "x" | "resume" | "job-description";
  sourceUrl: string | null;
  text: string;
};

/** Replaces this analysis's chunks on retry, so a failed attempt cannot leave a mixed corpus. */
export async function ingestDocuments(userId: string, analysisId: string, documents: SourceDocument[]) {
  await getOwnedJob(userId, analysisId);
  const chunks = documents.flatMap((document) => chunkText(document.text, 1200, 80).map((content, index) => ({
    user_id: userId, analysis_id: analysisId, document_id: document.documentId,
    document_type: document.documentType, platform: document.platform,
    source_url: document.sourceUrl, chunk_index: index, content,
  })));
  if (!chunks.length) throw new Error("No usable evidence chunks were found.");
  if (chunks.length > 32) throw new Error("The evidence is too long for one analysis. Use shorter documents or fewer sources.");

  const database = getSupabaseAdmin();
  const { error: deleteError } = await database.from("document_chunks").delete()
    .eq("user_id", userId).eq("analysis_id", analysisId);
  if (deleteError) throw new Error("Could not prepare analysis evidence storage.");
  const { error: insertError } = await database.from("document_chunks").insert(
    chunks,
  );
  if (insertError) throw new Error("Could not store analysis evidence.");
  return chunks.length;
}
