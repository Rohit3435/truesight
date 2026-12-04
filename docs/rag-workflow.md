# RAG workflow

RAG searches stored source excerpts before generation. This application uses native Supabase/PostgreSQL full-text search, not semantic embeddings.

1. Normalize public evidence or extract uploaded text.
2. Establish separate identity scopes before indexing.
3. Persist chunks in Supabase; generated `tsvector` columns and GIN indexes support search.
4. Run category-specific bounded OR/prefix text queries once. SQL ranks matches, and category round-robin selection preserves coverage. Literal source vocabulary handles otherwise empty multilingual searches.
5. Generate a compact structured Groq report from retrieved excerpts. The server derives citation IDs from genuine catalog quotations.
6. Independently audit conclusions with Groq, withhold unsupported findings, and cache the validated report.

Query routing does not need an additional model call. All LLM operations use Groq-hosted `openai/gpt-oss-120b`; the retired provider is absent from the active application.

Resume RAG retrieves JD requirements and corresponding resume material separately. Every requirement must cite JD evidence; positive matches must also cite resume evidence. Weighting and percentages are deterministic.

The consolidated migration preserves historical records and legacy vector values, but active ingestion does not write vectors and active retrieval does not read them. There are no generated number arrays standing in for embeddings, no local model and no provider-switching fallback.

The signed-in RPC filters by `auth.uid()`, analysis ID, document type and identity scope. Guest retrieval uses a separate service-role-only table and job UUID. Retrieval failure stops analysis; there is no direct-generation substitute.

Completed reports and synthesis checkpoints are cached per owned analysis/identity namespace. Bounded parallel groups save successful work before propagating capacity delays. See [verified performance](verification.md) and [deployment](deployment.md).
