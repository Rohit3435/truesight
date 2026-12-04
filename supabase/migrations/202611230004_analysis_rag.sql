-- Forward-only migration: each vector belongs to one owned analysis.
-- Deleting a scan cascades to its chunks, so history deletion also deletes RAG data.
alter table public.document_chunks
  add column analysis_id uuid references public.scan_jobs(id) on delete cascade,
  add column document_type text,
  add column document_id text,
  add column chunk_index integer,
  add column embedding_model text;
alter table public.scan_jobs add column rag_lease_until timestamptz;

-- Preserve any legacy rows. NOT VALID checks apply to new writes without
-- assuming an already-deployed project has an empty vector table.
alter table public.document_chunks alter column source_url drop not null;
alter table public.document_chunks add constraint document_chunks_new_rows_complete
  check (analysis_id is not null and document_type is not null and
         document_id is not null and chunk_index is not null and
         embedding_model is not null) not valid;
alter table public.document_chunks add constraint document_chunks_supported_model
  check (embedding_model = 'gemini-embedding-001') not valid;
alter table public.document_chunks add constraint document_chunks_type_check
  check (document_type in ('social', 'resume', 'job-description'));
alter table public.document_chunks add constraint document_chunks_index_check check (chunk_index >= 0);
alter table public.document_chunks add constraint document_chunks_unique_chunk
  unique (analysis_id, document_id, chunk_index);
create index document_chunks_analysis_type_idx on public.document_chunks (analysis_id, document_type);
-- Exact search avoids ANN post-filter misses on small, per-analysis corpora.
drop index if exists public.document_chunks_embedding_idx;

-- Privileged ingestion uses a verified user ID on the server. Browser access is
-- read-only and still subject to this policy and auth.uid().
grant select on public.document_chunks to authenticated;
create policy "Users delete their own chunks" on public.document_chunks
  for delete to authenticated using (user_id = (select auth.uid()));

drop function if exists public.match_document_chunks(vector, integer);
-- The old bulk-delete RPC can no longer work after scan_jobs grants were revoked.
-- Owned history deletion is handled by the authenticated API and FK cascade.
drop function if exists public.delete_my_scan_data();
create function public.match_analysis_chunks(
  query_embedding vector(768), analysis_id_input uuid,
  document_type_input text default null, match_count integer default 8,
  match_threshold double precision default 0.3
)
returns table(id uuid, content text, source_url text, platform text,
              document_type text, chunk_index integer, similarity double precision)
language sql stable security invoker set search_path = public as $$
  select c.id, c.content, c.source_url, c.platform, c.document_type, c.chunk_index,
         1 - (c.embedding <=> query_embedding) as similarity
  from public.document_chunks c
  where c.user_id = (select auth.uid())
    and c.analysis_id = analysis_id_input
    and (document_type_input is null or c.document_type = document_type_input)
    and 1 - (c.embedding <=> query_embedding) >= greatest(least(coalesce(match_threshold, 0.3), 1), -1)
  order by c.embedding <=> query_embedding, c.id
  limit least(greatest(coalesce(match_count, 8), 1), 12);
$$;
grant execute on function public.match_analysis_chunks(vector, uuid, text, integer, double precision) to authenticated;
revoke execute on function public.match_analysis_chunks(vector, uuid, text, integer, double precision) from public, anon;
