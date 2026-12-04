// Read-only live configuration diagnostics. Never prints credentials or tokens.
const env = process.env;
const base = env.NEXT_PUBLIC_SUPABASE_URL;
if (!base || !env.SUPABASE_SERVICE_ROLE_KEY || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
  console.log("Missing Supabase configuration"); process.exit(1);
}
const headers = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json" };
for (const table of ["document_chunks", "guest_evidence_chunks", "collection_reservations"]) {
  const response = await fetch(base + "/rest/v1/" + table + "?select=" + (table === "document_chunks" ? "scope_key" : "*") + "&limit=0", { headers });
  const data = await response.json();
  console.log(JSON.stringify({ check: table, status: response.status, code: data?.code, message: response.ok ? "Available" : data?.message }));
}
const settings = await fetch(base + "/auth/v1/settings", { headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY } });
const auth = await settings.json();
console.log(JSON.stringify({ check: "auth-providers", status: settings.status, google: auth.external?.google, email: auth.external?.email }));
const models = await fetch("https://api.groq.com/openai/v1/models", { headers: { Authorization: "Bearer " + env.GROQ_API_KEY } });
const data = await models.json();
console.log(JSON.stringify({ check: "groq-model", status: models.status, configuredModelAvailable: data.data?.some(item => item.id === "openai/gpt-oss-120b"), embeddingModels: data.data?.filter(item => /embed/i.test(item.id)).map(item => item.id) }));
const quotaResponse = await fetch("https://api.brightdata.com/trials/free_tier", { headers: { Authorization: "Bearer " + (env.BRIGHT_DATA_BILLING_READ_TOKEN || env.BRIGHT_DATA_API_TOKEN) } });
const quota = await quotaResponse.json().catch(() => ({}));
console.log(JSON.stringify({ check: "collection-free-credits", status: quotaResponse.status, verified: quotaResponse.ok && quota.is_enabled === true && quota.left_credits > 0 }));
