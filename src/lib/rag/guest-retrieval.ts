import "server-only";
import { getSupabaseAdmin } from "./supabase";
import { requireDevGuestMode } from "@/lib/dev-guest/config";
import type { RetrievedChunk } from "./retrieval";

export type GuestChunk = { document_id: string; document_type: RetrievedChunk["documentType"]; platform: string; source_url: string | null; chunk_index: number; content: string };
export async function storeGuestChunks(jobId: string, chunks: GuestChunk[]) {
  requireDevGuestMode();
  const db = getSupabaseAdmin();
  const previous = await db.from("guest_evidence_chunks").select("document_id,chunk_index,content,expires_at").eq("guest_job_id", jobId);
  if (previous.error) throw new Error("Evidence search is not configured. Apply the full-text migration.");
  const existing = new Map((previous.data ?? []).filter(row => Date.parse(row.expires_at) > Date.now()).map(row => [row.document_id + ":" + row.chunk_index, row.content]));
  if (existing.size === chunks.length && chunks.every(row => existing.get(row.document_id + ":" + row.chunk_index) === row.content)) return;
  const deletion = await db.from("guest_evidence_chunks").delete().eq("guest_job_id", jobId);
  if (deletion.error) throw new Error("Could not prepare evidence search.");
  const insertion = await db.from("guest_evidence_chunks").insert(chunks.map(chunk => ({ ...chunk, guest_job_id: jobId })));
  if (insertion.error) throw new Error("Could not store evidence for search.");
}

export async function retrieveGuestChunks(jobId: string, query: string, documentType?: RetrievedChunk["documentType"], count = 8): Promise<Array<RetrievedChunk & { documentId: string }>> {
  requireDevGuestMode();
  const { data, error } = await getSupabaseAdmin().rpc("match_guest_chunks", { query_text: query, job_id_input: jobId, document_type_input: documentType ?? null, match_count: count });
  if (error) throw new Error("Evidence search is unavailable. Apply the full-text migration.");
  return (data ?? []).map((row: Record<string, unknown>) => ({ id: String(row.id), documentId: String(row.document_id), content: String(row.content), sourceUrl: row.source_url ? String(row.source_url) : null, platform: String(row.platform), documentType: row.document_type as RetrievedChunk["documentType"], chunkIndex: Number(row.chunk_index), similarity: Number(row.rank) }));
}
