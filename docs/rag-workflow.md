# RAG workflow

RAG searches stored source excerpts before generation. This application uses native Supabase/PostgreSQL full-text search, not semantic embeddings.

1. Normalize public evidence or extract uploaded text.
2. Establish separate identity scopes before indexing.
3. Persist chunks in Supabase; generated `tsvector` columns and GIN indexes support search.
4. Run bounded OR/prefix text queries. Natural-language AND queries are unsuitable for category questions.
5. Use one compact Groq call to understand category queries and rerank genuinely retrieved candidates, with original-language search terms.
6. Retrieve again under the same identity/user scope and select only owned source IDs.
7. Generate a structured Groq report from retrieved excerpts and resolve exact source quotations.
8. Independently audit conclusions with Groq, withhold unsupported findings, and save the validated report.

Resume RAG retrieves JD requirements and corresponding resume material separately. The report requires `matchingSkills`, `missingOrUnprovenSkills`, `experienceAlignment`, recommendations and requirement citations. Every requirement must cite JD evidence; positive matches must also cite resume evidence. Weighting and percentages are deterministic.

The consolidated migration preserves historical records and legacy vector values, but active ingestion does not write vectors and active retrieval does not read them. There are no generated number arrays standing in for embeddings, no local model and no provider-switching fallback.

The signed-in RPC filters by `auth.uid()`, analysis ID, document type and identity scope. Guest retrieval uses a separate service-role-only table and job UUID. No search can use another group's chunks. Retrieval failure stops analysis; there is no direct-generation substitute.

See [deployment](deployment.md) for migration setup and [verification](verification.md) for live status.
