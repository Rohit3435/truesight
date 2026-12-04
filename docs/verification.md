# Verification — 2026-12-04

## Report performance fix

Performance fix: verified and ready to deploy. No deployment was performed.

The former stuck state was caused by the 8,000-token/minute generation limit, three model stages per report, repeated schema/citation repairs, serial identity groups and a five-second polling floor. The optional query-planner response also failed array-bound validation, ending the job after collection was already complete.

The active path now uses one category-specific SQL retrieval pass, Groq synthesis and an independent Groq evidence audit. No planner/model-reranking request remains. Prompt context is capped at 4,200 characters, and token budgets distinguish synthesis from the smaller audit. A token-admission budget permits bounded parallel groups without blindly issuing over-quota requests.

Successful groups and audited reports persist before another group retries. Capacity delays respect actual retry intervals and have a bounded three-minute retry window rather than exhausting a three-attempt counter. Analysis polling uses a 500 ms continuation delay instead of a fixed five seconds. Old failed jobs with collected evidence can resume the corrected pipeline without collection.

## Measured results

| Scenario | Browser time | Server analysis time | Detail |
| --- | --- | --- | --- |
| Three separate report tabs | 14.461 s | 9.623 s for the newly generated report | Reused two completed reports; generated the remaining X report. This is not a benchmark of three entirely fresh reports. |
| Fresh combined Instagram + X report | 9.460 s | 6.724 s | Used existing Narendra Modi source records; produced one probable-identity report with both platforms. |
| Reopen completed separate-report batch | 0.682 s | No model calls | All three saved reports returned. |
| Reopen completed combined report | 0.699 s | No model calls | One saved combined report returned. |

The combined benchmark used 34 genuine cached source records (13 Instagram, 21 X), not newly scraped data. The analysis selected seven source items. The separate reports retained isolated Instagram, LinkedIn and X evidence and all three remained accessible as tabs on one results page.

Browser checks validated source ownership and quotation matching for every displayed finding in both scenarios. No collector names, API errors or raw evidence IDs appeared in visible report text. Fresh whole batches may still take longer under an account-wide provider quota; 5–15 seconds is not guaranteed when external capacity is exhausted.

No scraping/trigger endpoint was called during these performance checks.

## Verification retained from integration testing

- Supabase full-text migration is available: scoped chunks, guest search table and durable collection reservations.
- Live two-user retrieval and identity-scope isolation passed. Anonymous retrieval and public guest-table reads were denied. Disposable accounts, job and evidence were cleaned up.
- Standalone Resume Analyzer completed in the website using resume/JD attachments plus pasted requirements. Required AI fields, recommendations, requirement citations and the deterministic score were displayed.
- Google sign-in redirected to Google's actual login screen with the configured Supabase callback; a personal account/consent round trip was not performed.
- Production guest endpoints returned 404, protected APIs returned 401 without authentication, and production had no guest banner. These previously completed checks were not repeated unnecessarily.
- Updated affected tests: 29 passed. TypeScript, lint and the complete production build passed.
- No active retired-provider imports, calls, environment settings or generation fallbacks remain.

## Deployment

Follow [the deployment configuration](deployment.md). The performance fix and production build are ready; deployment remains a separate user action. Existing authenticated/guest authorization and source-validation boundaries were preserved. The local server remains at http://localhost:3000.
