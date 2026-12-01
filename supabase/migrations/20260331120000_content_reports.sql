-- Denúncias de comentário / usuário (live, feed, etc.)
create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_user_id uuid references public.profiles (id) on delete set null,
  target_label text not null,
  reason text not null check (reason in ('spam', 'abuse', 'hate', 'sexual', 'other')),
  context text not null default 'live_comment',
  message_preview text,
  created_at timestamptz not null default now()
);

create index if not exists content_reports_created_idx on public.content_reports (created_at desc);
create index if not exists content_reports_reporter_idx on public.content_reports (reporter_id);

alter table public.content_reports enable row level security;

drop policy if exists content_reports_insert_own on public.content_reports;
create policy content_reports_insert_own
  on public.content_reports for insert to authenticated
  with check (reporter_id = auth.uid());

drop policy if exists content_reports_select_own on public.content_reports;
create policy content_reports_select_own
  on public.content_reports for select to authenticated
  using (reporter_id = auth.uid());
