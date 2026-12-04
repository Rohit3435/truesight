# Verification — 2026-12-04

Deployment readiness: **NOT READY**. No deployment was performed.

## Verified

- TypeScript: passes `tsc --noEmit` and the production build's type-checking phase.
- Lint: `npm run lint` passes.
- Automated checks: the 103-test suite passes; five restored Groq report-contract/citation tests also pass. No collection or AI requests occur in this suite.
- Production build: completes successfully, including all 23 generated pages and API routes.
- Real Groq generation: one opt-in synthetic Resume–JD comparison passed required properties, requirement citations and deterministic percentage bounds using only `openai/gpt-oss-120b`.
- Live Groq model discovery: configured model is available; no embedding model was exposed.
- Production runtime smoke: all three guest analysis endpoints return 404 despite explicit opt-in, protected social/resume endpoints and history return 401 without authentication, and the home page contains no guest banner.
- Supabase Auth settings: email and Google are enabled. End-to-end user sign-in and live two-user RLS isolation were not completed.
- Collection free-credit endpoint: HTTP 200, enabled free credits verified. No fresh collection was triggered because the database reservation prerequisite is missing.
- Browser scan form accepts the exact required same-person and different-person three-URL submissions. Errors remain professional, with no collector branding, credentials or internal IDs.
- Browser standalone Resume Analyzer accepts resume attachment, JD attachment and pasted JD text. Submission reaches the backend and reports the unavailable search service without fabricating a report.
- Browser mobile scan view at 390 px: no horizontal overflow after the decorative-layout fix; no collector branding appears.
- The resume production function trace contains PDF workers and is approximately 56 MiB; parsing has no local model/service dependency.

## Live results

FAIL below means **blocked or not fully verified**, not a mocked success.

| Requirement | Status | Evidence / blocker |
| --- | --- | --- |
| Instagram individual report | FAIL | End-to-end report not completed with the new SQL retrieval. |
| LinkedIn individual report | FAIL | Same database prerequisite. |
| X/Twitter individual report | FAIL | Same database prerequisite; not all required profiles have usable cached collection data. |
| Same-person combined report | FAIL | URL submission tested in browser; final collection/retrieval/report blocked. Grouping logic passes automated checks. |
| Different-person separate reports | FAIL | URL submission tested in browser; final three reports blocked. Automatic isolated grouping passes automated checks. |
| Mixed identity grouping | FAIL | Logic/checkpoint isolation passes tests; live multi-report result not completed. |
| Standalone Resume Analyzer | FAIL | Real Groq engine passes independently; website end-to-end retrieval is blocked. |
| Repeated cached report submissions | FAIL | No newly completed live full-text report was available to validate repeated browser reuse. |
| Groq-only generation | PASS | Source audit and a real schema/citation-validated generation check. |
| RAG without retired AI provider | FAIL | Implementation has no active dependency or calls, but the live SQL migration has not been applied. |
| Collector branding removed | PASS | Browser scan/resume error paths and source review. |
| Production security | FAIL | Runtime authentication/guest guards pass; live two-user RLS and full OAuth login remain unverified. |
| Production build | PASS | Complete successful production output. |

## Exact remaining actions

1. Sign in to the Supabase dashboard and apply [the consolidated migration](../supabase/migrations/202612040001_full_text_rag.sql). Current diagnostics report missing `document_chunks.scope_key`, `guest_evidence_chunks` and `collection_reservations`. Existing API credentials cannot execute schema SQL.
2. Run `node --env-file=.env.local scripts/verify-services.mjs` to confirm the three database checks pass.
3. Finish the specified live browser social scenarios using cached evidence first, or fresh collection only if the verified free-credit reservation permits it. Finish the standalone resume browser report and repeated cached-report checks.
4. Complete OAuth and two-dedicated-user RLS checks. The optional live RAG test creates and cleans up only its disposable test job.
5. Revoke/rotate the retired key printed in the earlier conversation. No real environment values are committed.
6. Follow [deployment configuration and environment names](deployment.md). Deploy only after the remaining live checks pass.

The development server is left running at http://localhost:3000. Diagnostic logs, screenshots, build output and the real environment file are excluded from Git.
