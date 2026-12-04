create table if not exists public.scan_jobs (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  job_type text not null check (job_type in ('social', 'resume')),
  status text not null check (status in ('pending', 'running', 'completed', 'failed')) default 'pending',
  provider_snapshots jsonb not null default '[]'::jsonb, result jsonb, error_message text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.scan_jobs enable row level security;
create policy "Users manage their own scan jobs" on public.scan_jobs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create or replace function public.delete_my_scan_data() returns void language plpgsql security invoker as $$ begin delete from public.scan_jobs where user_id = auth.uid(); delete from public.document_chunks where user_id = auth.uid(); end; $$;
