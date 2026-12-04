import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requireServerValue, serverEnv } from "@/lib/config/env";

export type RetrievedChunk = {
  id: string;
  content: string;
  sourceUrl: string | null;
  platform: string;
  documentType: "social" | "resume" | "job-description";
  chunkIndex: number;
  similarity: number;
};

/** Search runs with the user's JWT, never the service role. SQL also filters by analysis. */
export async function retrieveChunks(accessToken: string, analysisId: string, query: string,
  documentType?: RetrievedChunk["documentType"], count = 6, scopeKey = "default"): Promise<RetrievedChunk[]> {
  const topK = Number(process.env.RAG_TOP_K ?? "12");
  if (!Number.isInteger(topK) || topK < 1 || topK > 12) {
    throw new Error("RAG retrieval configuration is invalid.");
  }
  const client = createClient(
    requireServerValue(serverEnv.supabaseUrl, "NEXT_PUBLIC_SUPABASE_URL"),
    requireServerValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    { global: { headers: { Authorization: `Bearer ${accessToken}` } }, auth: { persistSession: false } },
  );
  const { data, error } = await client.rpc("match_analysis_chunks", {
    query_text: query, analysis_id_input: analysisId, scope_key_input: scopeKey,
    document_type_input: documentType ?? null, match_count: Math.min(Math.max(count, 1), topK),
  });
  if (error) throw new Error("Could not retrieve analysis evidence.");
  return (data ?? []).map((row: Record<string, unknown>) => ({
    id: String(row.id), content: String(row.content), sourceUrl: row.source_url ? String(row.source_url) : null,
    platform: String(row.platform), documentType: row.document_type as RetrievedChunk["documentType"],
    chunkIndex: Number(row.chunk_index), similarity: Number(row.rank),
  }));
}
