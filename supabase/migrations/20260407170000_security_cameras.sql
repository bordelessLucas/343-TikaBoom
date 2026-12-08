-- Câmeras privadas do usuário (estilo CFTV). Só o dono lê/escreve.

create table if not exists public.security_cameras (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) > 0 and length(name) <= 80),
  type text not null check (type in ('phone', 'ip')),
  status text not null default 'idle'
    check (status in ('idle', 'live', 'offline')),
  -- Celular (Daily privado)
  daily_room_name text,
  daily_room_url text,
  -- IP / RTSP / HLS
  stream_url text,
  stream_kind text check (stream_kind is null or stream_kind in ('hls', 'http', 'rtsp')),
  hls_url text,
  username text,
  password text,
  thumb_url text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists security_cameras_owner_idx
  on public.security_cameras (owner_id, sort_order, created_at desc);

alter table public.security_cameras enable row level security;

drop policy if exists security_cameras_select on public.security_cameras;
create policy security_cameras_select
  on public.security_cameras for select to authenticated
  using (owner_id = auth.uid());

drop policy if exists security_cameras_insert on public.security_cameras;
create policy security_cameras_insert
  on public.security_cameras for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists security_cameras_update on public.security_cameras;
create policy security_cameras_update
  on public.security_cameras for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists security_cameras_delete on public.security_cameras;
create policy security_cameras_delete
  on public.security_cameras for delete to authenticated
  using (owner_id = auth.uid());

create or replace function public.touch_security_cameras_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists security_cameras_updated_at on public.security_cameras;
create trigger security_cameras_updated_at
  before update on public.security_cameras
  for each row execute function public.touch_security_cameras_updated_at();
