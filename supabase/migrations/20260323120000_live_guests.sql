-- Convidados da LIVE (pedido → aceitar/recusar) + limite configurável
-- max_guests: 0 = sem limite prático (cap de aplicação); padrão 4 (estilo TikTok)

alter table public.lives
  add column if not exists max_guests integer not null default 4
    check (max_guests >= 0 and max_guests <= 99);

create table if not exists public.live_guests (
  id uuid primary key default gen_random_uuid(),
  live_id uuid not null references public.lives (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  display_name text not null,
  username text not null default 'user',
  photo_url text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'left')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (live_id, user_id)
);

create index if not exists live_guests_live_status_idx
  on public.live_guests (live_id, status, created_at desc);

create index if not exists live_guests_user_idx
  on public.live_guests (user_id, status);

alter table public.live_guests enable row level security;

-- Qualquer autenticado vê convidados de lives ativas (para grid / contagem)
drop policy if exists live_guests_select on public.live_guests;
create policy live_guests_select
  on public.live_guests for select to authenticated
  using (true);

-- Viewer pede para participar (só o próprio user)
drop policy if exists live_guests_insert_own on public.live_guests;
create policy live_guests_insert_own
  on public.live_guests for insert to authenticated
  with check (user_id = auth.uid());

-- Atualizar: próprio user (sair) OU host da live (aceitar/recusar)
drop policy if exists live_guests_update on public.live_guests;
create policy live_guests_update
  on public.live_guests for update to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.lives l
      where l.id = live_id and l.host_id = auth.uid()
    )
  )
  with check (
    user_id = auth.uid()
    or exists (
      select 1 from public.lives l
      where l.id = live_id and l.host_id = auth.uid()
    )
  );

drop policy if exists live_guests_delete on public.live_guests;
create policy live_guests_delete
  on public.live_guests for delete to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.lives l
      where l.id = live_id and l.host_id = auth.uid()
    )
  );

do $$
begin
  alter publication supabase_realtime add table public.live_guests;
exception
  when duplicate_object then null;
end $$;
