create extension if not exists vector;

create table if not exists public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null,
  source_url text not null,
  platform text not null check (platform in ('instagram', 'linkedin', 'x', 'resume', 'job-description')),
  embedding vector(768) not null,
  created_at timestamptz not null default now()
);
create index if not exists document_chunks_embedding_idx on public.document_chunks using ivfflat (embedding vector_cosine_ops) with (lists = 100);
alter table public.document_chunks enable row level security;
create policy "Users read only their own chunks" on public.document_chunks for select using (auth.uid() = user_id);

create or replace function public.match_document_chunks(query_embedding vector(768), match_user_id uuid, match_count int default 12)
returns table(content text, source_url text, platform text, similarity float)
language sql stable security definer set search_path = public as $$
  select content, source_url, platform, 1 - (embedding <=> query_embedding)
  from document_chunks where user_id = match_user_id
  order by embedding <=> query_embedding limit match_count;
$$;
