// Explicit live isolation check. Creates two disposable users/jobs and cleans up in finally.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
if (process.env.TRUESIGHT_RLS_TEST !== "1") throw new Error("Set TRUESIGHT_RLS_TEST=1 to opt in.");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, options);
const created = [];
let jobId;
const assert = (condition, message) => { if (!condition) throw new Error(message); };
try {
  const clients = [];
  for (let index = 0; index < 2; index++) {
    const email = "integration-" + randomUUID() + "@truesight.example";
    const password = randomUUID() + randomUUID();
    const user = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    assert(!user.error && user.data.user, "Could not create disposable isolation-test user.");
    created.push(user.data.user.id);
    const client = createClient(url, anon, options);
    const login = await client.auth.signInWithPassword({ email, password });
    assert(!login.error && login.data.session, "Disposable user could not authenticate.");
    clients.push(client);
  }
  const job = await admin.from("scan_jobs").insert({ user_id: created[0], job_type: "social", status: "pending" }).select("id").single();
  assert(!job.error && job.data, "Could not create disposable job.");
  jobId = job.data.id;
  const stored = await admin.from("document_chunks").insert(["alpha", "beta"].map(scope => ({
    user_id: created[0], analysis_id: jobId, scope_key: scope, document_id: "synthetic-" + scope,
    document_type: "social", platform: "x", source_url: "https://x.com/synthetic_fixture",
    chunk_index: 0, content: "SYNTHETIC " + scope + " TypeScript project evidence. Not a real profile.",
  })));
  assert(!stored.error, "Could not store full-text evidence without vectors.");
  const args = { query_text: "TypeScript projects", analysis_id_input: jobId, document_type_input: "social", scope_key_input: "alpha", match_count: 8 };
  const own = await clients[0].rpc("match_analysis_chunks", args);
  assert(!own.error && own.data?.length === 1 && own.data[0].content.includes("alpha"), "Owned scoped retrieval failed.");
  const foreign = await clients[1].rpc("match_analysis_chunks", args);
  assert(!foreign.error && foreign.data?.length === 0, "Cross-user evidence was not isolated.");
  const otherGroup = await clients[0].rpc("match_analysis_chunks", { ...args, scope_key_input: "beta" });
  assert(!otherGroup.error && otherGroup.data?.length === 1 && otherGroup.data[0].content.includes("beta"), "Identity scopes were not isolated.");
  const anonymous = createClient(url, anon, options);
  const anonymousRpc = await anonymous.rpc("match_analysis_chunks", args);
  assert(anonymousRpc.error || anonymousRpc.data?.length === 0, "Anonymous retrieval exposed evidence.");
  const guestRead = await anonymous.from("guest_evidence_chunks").select("id").limit(1);
  assert(guestRead.error || guestRead.data?.length === 0, "Guest evidence permitted public reads.");
  console.log(JSON.stringify({ authenticatedRetrieval: "PASS", userIsolation: "PASS", identityScopeIsolation: "PASS", anonymousRetrievalDenied: "PASS", guestTablePrivate: "PASS" }));
} finally {
  if (jobId) {
    const removal = await admin.from("scan_jobs").delete().eq("id", jobId).eq("user_id", created[0]);
    assert(!removal.error, "Disposable job cleanup failed.");
    const remaining = await admin.from("document_chunks").select("id").eq("analysis_id", jobId);
    assert(!remaining.error && remaining.data?.length === 0, "Cascade cleanup left disposable evidence.");
  }
  for (const id of created) {
    const removal = await admin.auth.admin.deleteUser(id);
    assert(!removal.error, "Disposable test-user cleanup failed.");
  }
  console.log("Disposable test users, job and evidence cleaned up.");
}
