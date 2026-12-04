# Architecture

Public profile URLs are validated and normalized before collection. One to three platforms are accepted. Existing account snapshots are reused only after verifying their actual input URL, with a seven-day freshness bound. New requests require verified free credits plus a durable reservation.

Browser → authenticated Next.js route → owned Supabase job → asynchronous public-data collection → normalized evidence → identity groups → indexed Postgres chunks → scoped full-text retrieval → SQL-ranked evidence selection → Groq synthesis → Groq source audit → saved reports → tabbed results.

A matching normalized handle supports a probable association, not independent identity verification. Contradictory full names keep profiles separate. Ambiguous profiles are separate rather than silently merged. Each identity group has its own search scope, model context and checkpoints. Up to two groups advance concurrently when token capacity permits; completed groups are retained on retry. Group and user boundaries are checked before synthesis.

All generation uses the Groq client and `openai/gpt-oss-120b`. Strict JSON schemas require every property, preserve enums and reject additional fields. Zod enforces full runtime bounds. Source-scoped quotation IDs resolve to unchanged original text; fabricated, foreign or unlinked citations fail validation. A separate audit withholds unsupported findings and fails incomplete audits.

Resume uploads and pasted JDs stay independent from social reports. Files are parsed in memory; JD and resume excerpts are indexed separately. The model supplies requirement classifications and citations, while code deduplicates requirements, assigns weights and computes the score.

Signed-in writes verify an owned job. Reads use the user's JWT, RLS and a security-invoker search RPC filtered by user, analysis, document type and identity scope. History deletion cascades to analysis evidence. Service-role keys never enter browser code.

Development guest endpoints require explicit development opt-in and a loopback request URL. Guest data is private Supabase storage plus service-role-only expiring SQL corpora, with a distinct UUID per job/group. Production guest endpoints return 404 even if the opt-in environment variable is set.

Database leases prevent concurrent analysis of one job. Synthesis drafts and audited report caches survive function restarts. Rate limits return bounded retry delays, and serverless retries reuse the existing evidence. Detailed provider diagnostics stay server-side; user-facing errors are sanitized.
