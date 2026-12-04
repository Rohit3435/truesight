# API integrations

The browser calls Next.js routes. AI, collection and service-role credentials are server-only.

## AI

`src/lib/ai/groq.ts` calls only the Groq chat-completions endpoint, with fixed model `openai/gpt-oss-120b`. Report synthesis, audits, retrieval reasoning and Resume–JD analysis share this client. There is no other model/provider fallback.

Requests use strict JSON-schema output, compact prompts and bounded output tokens. A truncated completion is rejected. Server validation checks required properties, bounds and source citations. Retriable provider errors carry bounded cooldowns; social jobs persist retry state and resume checkpoints.

Groq's live model list exposed no embedding model during verification. Full-text RAG uses Supabase instead. The required model supports strict output per [Groq structured outputs](https://console.groq.com/docs/structured-outputs).

## Collection

The existing collector starts asynchronous snapshots and polls their status. Inputs are verified before cached snapshot reuse. Free-credit checks never enable billing. A database transaction reserves free capacity and prevents duplicate triggers across instances. Unknown accounting or reservation state blocks collection.

## Supabase

Authentication verifies bearer tokens on the server. Owned jobs and identity-scoped evidence use Postgres, JWT/RLS and invoker RPCs. Development guest objects use a private bucket; their search table permits service-role access only. The consolidated migration must be applied before these new SQL paths work.

See [architecture](architecture.md), [RAG](rag-workflow.md) and [deployment](deployment.md).
