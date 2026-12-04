# Deployment

Do not deploy until the live checks in [verification](verification.md) are complete.

## Database prerequisite

For the configured existing database, apply [202612040001_full_text_rag.sql](../supabase/migrations/202612040001_full_text_rag.sql) once in the Supabase SQL editor. It is transactional and preserves jobs, reports, source text and legacy vector values. It relaxes retired vector requirements, adds indexed text search and per-identity scopes, and adds service-role-only guest evidence and collection reservations. Legacy vectors are never read or mixed with text search.

For a brand-new database, apply all five migration files in filename order. The first four are historical migrations; do not edit or reapply them to an existing project.

The API service-role key cannot execute arbitrary schema migrations. Dashboard sign-in or a configured database migration connection is required. Run the read-only service verification script after applying the migration.

## Required Vercel environment variables

Set these for each deployment environment:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GROQ_API_KEY`
- `BRIGHT_DATA_API_TOKEN`
- `BRIGHT_DATA_INSTAGRAM_DATASET_ID`
- `BRIGHT_DATA_LINKEDIN_DATASET_ID`
- `BRIGHT_DATA_X_DATASET_ID`

Optional: `BRIGHT_DATA_BILLING_READ_TOKEN` if the primary collection token cannot read free credits; `RAG_TOP_K=12`; `INTELLIGENCE_MAX_ITEMS=200`; `INTELLIGENCE_MAX_CHUNKS=240`; `INTELLIGENCE_RETRIEVAL_K=6`; `INTELLIGENCE_CONTEXT_CHARACTERS=10000` (allowed 4000–16000).

The generation model is fixed in code; no model override or fallback key is required. Remove retired AI provider/model variables from Vercel. Do not set `ENABLE_DEV_GUEST_MODE` in production. Even if set, production endpoints deny guest requests.

## Vercel project settings

1. Import the repository with root directory `truesight` when importing its parent folder; if importing this Git repository directly, leave the root as `./`.
2. Framework: Next.js. Install: `npm ci`. Build: `npm run build`. Use a supported Node.js 22+ runtime.
3. Enable Fluid compute. Social polling routes have a 300-second maximum; resume routes have 180 seconds. No detached work is required after an HTTP response; polling resumes durable progress. See [Vercel duration limits](https://vercel.com/docs/functions/limitations).
4. Supabase Auth: set the final site URL and allow local, preview and production redirect URLs ending in `/scan`. Google and LinkedIn OAuth use Supabase's configured providers; full account login still requires a real user session.
5. Keep all attachments together under 4 MiB; this leaves multipart overhead below Vercel's request-body limit. Document parsing is in memory. The traced resume function includes its PDF workers and is approximately 56 MiB locally.
6. Verify two-user RLS isolation, all specified live social scenarios and the standalone resume website before publishing.
7. After verification, deploy and run the same authenticated smoke checks on the deployed origin.

No paid billing, credit purchases, local inference service or extra hosting is configured. Fresh collection requires a verified free-credit check and an atomic database reservation. Unknown credit state fails closed.

The retired API key printed in an earlier session should be revoked/rotated. It has been removed from the local environment and is not part of the commit. Logs and screenshots are ignored.
