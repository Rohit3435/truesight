-- The original function accepted any user ID while running as its owner.
-- Replace it with an invoker function that always uses the signed-in user.
drop function if exists public.match_document_chunks(vector, uuid, integer);

create or replace function public.match_document_chunks(query_embedding vector(768), match_count integer default 12)
returns table(content text, source_url text, platform text, similarity double precision)
language sql stable security invoker set search_path = public as $$
  select chunks.content, chunks.source_url, chunks.platform,
         1 - (chunks.embedding <=> query_embedding) as similarity
  from public.document_chunks as chunks
  where chunks.user_id = auth.uid()
  order by chunks.embedding <=> query_embedding
  limit least(greatest(match_count, 1), 20);
$$;

grant execute on function public.match_document_chunks(vector, integer) to authenticated;

-- Browser clients may read/delete their own history through the API only.
-- They cannot insert fabricated results, modify provider snapshots, or read
-- snapshot IDs directly using the Supabase anon key.
drop policy if exists "Users manage their own scan jobs" on public.scan_jobs;
revoke all on public.scan_jobs from anon, authenticated;

-- The server verifies ownership for history and deletion; its service role
-- bypasses RLS. No direct browser policy is needed for these sensitive rows.
