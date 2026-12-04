import "server-only";
import { getSupabaseAdmin } from "@/lib/rag/supabase";

export async function createSocialJob(userId: string, snapshots: unknown) {
  const { data, error } = await getSupabaseAdmin().from("scan_jobs").insert({ user_id: userId, job_type: "social", status: "pending", provider_snapshots: snapshots }).select("id").single();
  if (error || !data) throw new Error("Could not save the scan job."); return data.id as string;
}
export async function createResumeJob(userId: string): Promise<string> {
  const { data, error } = await getSupabaseAdmin().from("scan_jobs")
    .insert({ user_id: userId, job_type: "resume", status: "pending" }).select("id").single();
  if (error || !data) throw new Error("Could not create a resume analysis job.");
  return data.id as string;
}
export async function getOwnedJob(userId: string, jobId: string) {
  const { data, error } = await getSupabaseAdmin().from("scan_jobs").select("*").eq("id", jobId).eq("user_id", userId).single();
  if (error || !data) throw new Error("Scan job was not found."); return data;
}
export async function updateOwnedJob(userId: string, jobId: string, values: Record<string, unknown>) {
  const { error } = await getSupabaseAdmin().from("scan_jobs").update({ ...values, updated_at: new Date().toISOString() }).eq("id", jobId).eq("user_id", userId);
  if (error) throw new Error("Could not update the scan job.");
}

/** Only one polling request may perform costly RAG work at a time. A stale lease expires after a serverless crash. */
export async function claimAnalysis(userId: string, jobId: string): Promise<boolean> {
  const now = new Date();
  const until = new Date(now.getTime() + 360_000).toISOString();
  const { data, error } = await getSupabaseAdmin().from("scan_jobs")
    .update({ rag_lease_until: until, status: "running" })
    .eq("id", jobId).eq("user_id", userId)
    .in("status", ["pending", "running"])
    .or(`rag_lease_until.is.null,rag_lease_until.lt.${now.toISOString()}`)
    .select("id");
  if (error) throw new Error("Could not claim this analysis job.");
  return (data ?? []).length === 1;
}
