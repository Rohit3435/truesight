# TrueSight AI

TrueSight analyzes public Instagram, LinkedIn and X profile evidence and compares submitted resumes with job descriptions. It uses Next.js, Supabase Auth/Postgres/Storage, Groq-hosted `openai/gpt-oss-120b`, and the existing public-data collector. No local model, embedding API or additional AI provider is used.

Matching normalized handles without contradictory profile evidence form a **probable** identity group. Conflicting or ambiguous profiles remain separate. One submission automatically prepares all group reports and presents them as tabs on the results page.

## Run

Use Node.js 22 or newer, install with `npm ci`, copy the placeholders in [.env.example](.env.example) into an ignored local environment file, and apply the SQL migrations in order. Existing databases through migration 004 need only [the consolidated full-text migration](supabase/migrations/202612040001_full_text_rag.sql).

Run `npm run dev` and open http://localhost:3000.

## Verification

- `npx tsc --noEmit`
- `npm run lint`
- `npm test` (mocked unit/integration checks, no scraping)
- `npm run build`
- `node --env-file=.env.local scripts/production-smoke.mjs` (real production authentication and guest-mode checks)
- `node --env-file=.env.local scripts/verify-services.mjs` (read-only live configuration checks)

Live tests are explicitly opt-in and separate from the normal suite. See [verification status](docs/verification.md) and [deployment](docs/deployment.md). A successful build does not establish successful live collection or retrieval.

Reports cite retrieved source excerpts and are advisory. Social reports never determine personal integrity, private conduct or employment suitability. Resume scores use only submitted professional documents.
