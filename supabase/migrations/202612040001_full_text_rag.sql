-- Consolidated forward migration. Apply after 202611230004_analysis_rag.sql.
-- Existing jobs, reports, source text and legacy vectors are preserved.
begin;
alter table public.document_chunks drop constraint if exists document_chunks_supported_model;
alter table public.document_chunks drop constraint if exists document_chunks_new_rows_complete;
alter table public.document_chunks alter column embedding drop not null;
alter table public.document_chunks add constraint document_chunks_new_rows_complete
  check (analysis_id is not null and document_type is not null and document_id is not null and chunk_index is not null) not valid;
alter table public.document_chunks add column if not exists scope_key text not null default 'default';
alter table public.document_chunks drop constraint if exists document_chunks_unique_chunk;
alter table public.document_chunks add constraint document_chunks_unique_chunk unique (analysis_id, scope_key, document_id, chunk_index);
alter table public.document_chunks add column if not exists search_vector tsvector
  generated always as (to_tsvector('simple', coalesce(content, ''))) stored;
create index if not exists document_chunks_search_vector_idx on public.document_chunks using gin (search_vector);
create index if not exists document_chunks_scope_idx on public.document_chunks (analysis_id, scope_key, document_type);

-- A bounded OR query suits evidence questions: natural-language AND would miss
-- virtually every source. No approximate vectors or generated embeddings.
create or replace function public.evidence_query(query_text text) returns tsquery
language sql immutable set search_path = public as $$
  select to_tsquery('simple', coalesce(string_agg(quote_literal(term) || ':*', ' | '), ''))
  from (select distinct token as term
        from regexp_split_to_table(lower(left(coalesce(query_text, ''), 2400)), '[^[:alnum:]_]+') token
        where length(token) between 3 and 64
          and token not in ('what','which','where','when','this','that','with','from','have','does','into','only','across','their','there','about','described','directly','observable','public','profile','evidence','resume','description','without','are','and','the','for','not','but')
        limit 64) terms;
$$;

drop function if exists public.match_analysis_chunks(vector, uuid, text, integer, double precision);
create or replace function public.match_analysis_chunks(
  query_text text, analysis_id_input uuid, document_type_input text default null,
  match_count integer default 8, scope_key_input text default 'default'
)
returns table(id uuid, content text, source_url text, platform text,
              document_type text, chunk_index integer, rank real)
language sql stable security invoker set search_path = public as $$
  select c.id, c.content, c.source_url, c.platform, c.document_type, c.chunk_index,
         ts_rank_cd(c.search_vector, public.evidence_query(query_text)) as rank
  from public.document_chunks c
  where c.user_id = (select auth.uid()) and c.analysis_id = analysis_id_input
    and c.scope_key = scope_key_input
    and (document_type_input is null or c.document_type = document_type_input)
    and c.search_vector @@ public.evidence_query(query_text)
  order by rank desc, c.id limit least(greatest(coalesce(match_count, 8), 1), 12);
$$;
revoke all on function public.match_analysis_chunks(text, uuid, text, integer, text) from public, anon;
grant execute on function public.match_analysis_chunks(text, uuid, text, integer, text) to authenticated;

-- Guest corpora are private, expiring and service-role-only. No production
-- endpoint accepts guest requests. Each job/group has a distinct UUID.
create table if not exists public.guest_evidence_chunks (
  id uuid primary key default gen_random_uuid(), guest_job_id uuid not null,
  document_id text not null, document_type text not null check (document_type in ('social','resume','job-description')),
  platform text not null, source_url text, chunk_index integer not null, content text not null,
  expires_at timestamptz not null default now() + interval '1 day',
  search_vector tsvector generated always as (to_tsvector('simple', coalesce(content, ''))) stored,
  unique (guest_job_id, document_id, chunk_index)
);
alter table public.guest_evidence_chunks enable row level security;
revoke all on public.guest_evidence_chunks from public, anon, authenticated;
grant all on public.guest_evidence_chunks to service_role;
create index if not exists guest_evidence_chunks_search_idx on public.guest_evidence_chunks using gin (search_vector);
create or replace function public.match_guest_chunks(query_text text, job_id_input uuid, document_type_input text default null, match_count integer default 8)
returns table(id uuid, document_id text, content text, source_url text, platform text, document_type text, chunk_index integer, rank real)
language sql stable security invoker set search_path = public as $$
  select c.id, c.document_id, c.content, c.source_url, c.platform, c.document_type, c.chunk_index,
         ts_rank_cd(c.search_vector, public.evidence_query(query_text)) as rank
  from public.guest_evidence_chunks c
  where c.guest_job_id = job_id_input and c.expires_at > now()
    and (document_type_input is null or c.document_type = document_type_input)
    and c.search_vector @@ public.evidence_query(query_text)
  order by rank desc, c.id limit least(greatest(coalesce(match_count, 8), 1), 12);
$$;
revoke all on function public.match_guest_chunks(text, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.match_guest_chunks(text, uuid, text, integer) to service_role;

-- Durable duplicate prevention and conservative free-credit reservation.
create table if not exists public.collection_reservations (
  profile_key text primary key, month text not null, state text not null default 'reserved',
  snapshot jsonb, created_at timestamptz not null default now()
);
alter table public.collection_reservations enable row level security;
revoke all on public.collection_reservations from public, anon, authenticated;
grant all on public.collection_reservations to service_role;
create or replace function public.reserve_free_collection(profile_key_input text, credits_input integer)
returns boolean language plpgsql security invoker set search_path = public as $$
declare used integer;
begin
  perform pg_advisory_xact_lock(hashtext('truesight-free-collections'));
  if exists(select 1 from public.collection_reservations where profile_key = profile_key_input) then return false; end if;
  select count(*) into used from public.collection_reservations where month = to_char(now(), 'YYYY-MM');
  if credits_input < used + 2 then return false; end if;
  insert into public.collection_reservations(profile_key, month) values(profile_key_input, to_char(now(), 'YYYY-MM'));
  return true;
end; $$;
revoke all on function public.reserve_free_collection(text, integer) from public, anon, authenticated;
grant execute on function public.reserve_free_collection(text, integer) to service_role;
commit;
