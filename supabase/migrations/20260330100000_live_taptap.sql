-- Tap Tap da LIVE: curtidas sem custo que viram pontos para o host.
-- Rode no SQL Editor do Supabase.
--
-- * lives.like_count         total de curtidas da live (barra de coração / pontos)
-- * live_likes               total por espectador + balde de fichas (anti-spam)
-- * live_tap(live, count)    única forma de aumentar like_count (security definer)
--
-- Limite: balde de 60 fichas, reposição de 25 toques/s por espectador.

alter table public.lives
  add column if not exists like_count bigint not null default 0
    check (like_count >= 0);

create table if not exists public.live_likes (
  live_id uuid not null references public.lives (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  like_count bigint not null default 0,
  tokens numeric not null default 60,
  refilled_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (live_id, user_id)
);

create index if not exists live_likes_top_idx
  on public.live_likes (live_id, like_count desc);

alter table public.live_likes enable row level security;

-- Cada um lê só o próprio total (ranking de fãs entra depois via RPC)
drop policy if exists live_likes_select_own on public.live_likes;
create policy live_likes_select_own
  on public.live_likes for select to authenticated
  using (user_id = auth.uid());

-- Bloqueia edição direta de lives.like_count (a policy lives_update é aberta).
create or replace function public.lives_guard_like_count()
returns trigger
language plpgsql
as $$
begin
  if new.like_count is distinct from old.like_count
     and coalesce(current_setting('app.live_tap', true), '') <> 'on' then
    new.like_count := old.like_count;
  end if;
  return new;
end;
$$;

drop trigger if exists lives_guard_like_count on public.lives;
create trigger lives_guard_like_count
  before update on public.lives
  for each row execute function public.lives_guard_like_count();

create or replace function public.live_tap(p_live_id uuid, p_count integer)
returns table (applied integer, live_total bigint, my_total bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_live public.lives%rowtype;
  v_row public.live_likes%rowtype;
  v_tokens numeric;
  v_allowed integer;
  v_live_total bigint;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if p_count is null or p_count < 1 then
    raise exception 'INVALID_COUNT';
  end if;

  select * into v_live from public.lives where id = p_live_id;
  if not found or v_live.status <> 'live' then
    raise exception 'LIVE_ENDED';
  end if;
  if v_live.host_id = v_uid then
    raise exception 'HOST_CANNOT_TAP';
  end if;

  insert into public.live_likes (live_id, user_id)
  values (p_live_id, v_uid)
  on conflict (live_id, user_id) do nothing;

  select * into v_row
  from public.live_likes
  where live_id = p_live_id and user_id = v_uid
  for update;

  v_tokens := least(
    60,
    v_row.tokens + extract(epoch from (now() - v_row.refilled_at)) * 25
  );
  v_allowed := greatest(0, least(p_count, 100, floor(v_tokens)::integer));

  update public.live_likes
  set tokens = v_tokens - v_allowed,
      refilled_at = now(),
      like_count = like_count + v_allowed,
      updated_at = now()
  where live_id = p_live_id and user_id = v_uid
  returning like_count into my_total;

  if v_allowed > 0 then
    perform set_config('app.live_tap', 'on', true);
    update public.lives
    set like_count = like_count + v_allowed
    where id = p_live_id
    returning like_count into v_live_total;
    perform set_config('app.live_tap', 'off', true);
  else
    select l.like_count into v_live_total from public.lives l where l.id = p_live_id;
  end if;

  applied := v_allowed;
  live_total := v_live_total;
  return next;
end;
$$;

revoke all on function public.live_tap(uuid, integer) from public;
grant execute on function public.live_tap(uuid, integer) to authenticated;
