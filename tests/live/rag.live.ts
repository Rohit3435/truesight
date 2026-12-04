import { describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));
import { ingestDocuments } from "@/lib/rag/storage";
import { retrieveChunks } from "@/lib/rag/retrieval";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set for the opt-in live test.`);
  return value;
}

describe("opt-in live RAG round trip", () => {
  it("stores, searches, isolates, and deletes disposable full-text chunks", async () => {
    if (process.env.TRUESIGHT_LIVE_TEST !== "1") throw new Error("Set TRUESIGHT_LIVE_TEST=1 to explicitly allow live provider calls.");
    const url = required("NEXT_PUBLIC_SUPABASE_URL");
    const anon = required("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    const admin = createClient(url, required("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
    const first = createClient(url, anon, { auth: { persistSession: false } });
    const second = createClient(url, anon, { auth: { persistSession: false } });
    const firstLogin = await first.auth.signInWithPassword({ email: required("TRUESIGHT_TEST_EMAIL"), password: required("TRUESIGHT_TEST_PASSWORD") });
    const secondLogin = await second.auth.signInWithPassword({ email: required("TRUESIGHT_TEST_OTHER_EMAIL"), password: required("TRUESIGHT_TEST_OTHER_PASSWORD") });
    if (!firstLogin.data.user || !firstLogin.data.session || !secondLogin.data.session) throw new Error("Dedicated live test users could not sign in.");
    let jobId: string | undefined;
    try {
      const created = await admin.from("scan_jobs").insert({ user_id: firstLogin.data.user.id, job_type: "resume", status: "pending" }).select("id").single();
      if (created.error || !created.data) throw new Error("Could not create disposable live test job.");
      const currentJobId: string = created.data.id;
      jobId = currentJobId;
      await ingestDocuments(firstLogin.data.user.id, currentJobId, [{ documentId: "live-test", documentType: "resume", platform: "resume", sourceUrl: null, text: "Disposable evidence: TypeScript React application development." }]);
      const own = await retrieveChunks(firstLogin.data.session.access_token, currentJobId, "TypeScript React development", "resume");
      const other = await retrieveChunks(secondLogin.data.session.access_token, currentJobId, "TypeScript React development", "resume");
      expect(own.length).toBeGreaterThan(0);
      expect(other).toEqual([]);
    } finally {
      if (jobId) {
        const removed = await admin.from("scan_jobs").delete().eq("id", jobId).eq("user_id", firstLogin.data.user.id);
        if (removed.error) throw new Error("Live test cleanup failed; delete the disposable scan job manually.");
        const remaining = await admin.from("document_chunks").select("id", { count: "exact", head: true }).eq("analysis_id", jobId);
        if (remaining.error || remaining.count !== 0) throw new Error("Live test detected orphaned evidence after job deletion.");
      }
      await first.auth.signOut();
      await second.auth.signOut();
    }
  });
});
