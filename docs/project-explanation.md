# Project explanation

TrueSight provides source-backed public-profile reports and a standalone resume/JD comparison. It uses the same purple dashboard design for Instagram, LinkedIn and X. One submission can include all three URLs.

Normalized handles and available profile names determine probable identity groups. Matching profiles can share a report, while unrelated or ambiguous identities are analyzed separately and shown as tabs. Platform attribution and original public links remain available.

Public-data collection is asynchronous and cache-first. Selected evidence becomes searchable Supabase text chunks. Groq understands retrieval queries, ranks retrieved candidates, writes the report and audits source support. Nothing depends on a locally hosted model or a persistent local filesystem.

Resume analysis extracts uploaded files in memory and compares professional documents only. The model classifies cited JD requirements; deterministic code computes a weighted score. Missing evidence is not proof of a missing qualification.

Authentication and owned jobs protect production routes. RLS and explicit analysis/group scopes protect retrieved evidence. A build or mocked test does not prove live cloud behavior: see [verification](verification.md) for outstanding external blockers and [deployment](deployment.md) for exact setup.
