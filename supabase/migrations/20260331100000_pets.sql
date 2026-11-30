-- Pets: um bichinho por usuário (cachorro, gato, tigre, coelho, panda).
-- Fome, higiene e alegria caem com o tempo; cuidar custa dinheiro da carteira
-- (ração, banho, brinquedos). O pet também pode ir para a LIVE do dono.
-- Rode no SQL Editor do Supabase (depois da migration da carteira).

-- ---------------------------------------------------------------- catálogo
create table if not exists public.pet_items (
  id text primary key,
  kind text not null check (kind in ('food', 'bath', 'toy')),
  name text not null,
  icon text not null,             -- nome de ícone MaterialCommunityIcons
  price_cents integer not null check (price_cents > 0),
  hunger integer not null default 0,
  hygiene integer not null default 0,
  happiness integer not null default 0,
  xp integer not null default 0,
  sort integer not null default 0,
  active boolean not null default true
);

alter table public.pet_items enable row level security;
drop policy if exists pet_items_select on public.pet_items;
create policy pet_items_select on public.pet_items
  for select to authenticated using (active);

insert into public.pet_items (id, kind, name, icon, price_cents, hunger, hygiene, happiness, xp, sort) values
  ('food_kibble',  'food', 'Ração',            'bowl-mix',       50,  25,   0,   0,  3, 10),
  ('food_treat',   'food', 'Petisco',          'cookie',        100,  10,   0,  20,  5, 20),
  ('food_premium', 'food', 'Ração premium',    'food-drumstick',200,  60,   0,   8,  8, 30),
  ('food_feast',   'food', 'Banquete',         'food-steak',    500, 100,   0,  15, 18, 40),
  ('bath_wipes',   'bath', 'Lenço úmido',      'broom',          60,   0,  20,   0,  2, 10),
  ('bath_soap',    'bath', 'Banho de sabonete','shower-head',   150,   0,  60,   0,  6, 20),
  ('bath_spa',     'bath', 'Banho de espuma',  'bathtub',       400,   0, 100,  15, 14, 30),
  ('toy_ball',     'toy',  'Bolinha',          'tennis-ball',   100,   0,   0,  25,  4, 10),
  ('toy_plush',    'toy',  'Pelúcia',          'teddy-bear',    300,   0,   0,  60,  9, 20),
  ('toy_park',     'toy',  'Dia no parque',    'tree',          600, -10,   0, 100, 16, 30)
on conflict (id) do update set
  kind = excluded.kind, name = excluded.name, icon = excluded.icon,
  price_cents = excluded.price_cents, hunger = excluded.hunger,
  hygiene = excluded.hygiene, happiness = excluded.happiness,
  xp = excluded.xp, sort = excluded.sort;

-- -------------------------------------------------------------------- pets
create table if not exists public.pets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 16),
  species text not null check (species in ('dog', 'cat', 'tiger', 'bunny', 'panda')),
  hunger integer not null default 80 check (hunger between 0 and 100),
  hygiene integer not null default 80 check (hygiene between 0 and 100),
  happiness integer not null default 80 check (happiness between 0 and 100),
  xp integer not null default 0 check (xp >= 0),
  stats_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.pets enable row level security;
drop policy if exists pets_select_own on public.pets;
create policy pets_select_own on public.pets
  for select to authenticated using (owner_id = auth.uid());
-- escrita só pelas funções abaixo

create table if not exists public.pet_inventory (
  owner_id uuid not null references public.profiles (id) on delete cascade,
  item_id text not null references public.pet_items (id),
  qty integer not null default 0 check (qty >= 0),
  primary key (owner_id, item_id)
);

alter table public.pet_inventory enable row level security;
drop policy if exists pet_inventory_select_own on public.pet_inventory;
create policy pet_inventory_select_own on public.pet_inventory
  for select to authenticated using (owner_id = auth.uid());

-- ------------------------------------------------------- desgaste com o tempo
-- fome -5/h, higiene -3/h, alegria -4/h (-7/h se estava com muita fome)
create or replace function public._pet_tick(p_owner uuid)
returns public.pets
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.pets%rowtype;
  h numeric;
begin
  select * into v from public.pets where owner_id = p_owner for update;
  if not found then
    raise exception 'NO_PET';
  end if;

  h := greatest(0, extract(epoch from (now() - v.stats_at)) / 3600.0);

  update public.pets set
    happiness = greatest(0, round(v.happiness - h * (case when v.hunger < 20 then 7 else 4 end))::int),
    hunger    = greatest(0, round(v.hunger - h * 5)::int),
    hygiene   = greatest(0, round(v.hygiene - h * 3)::int),
    stats_at  = now()
  where id = v.id
  returning * into v;

  return v;
end;
$$;

revoke all on function public._pet_tick(uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------- funções
create or replace function public.pet_get()
returns setof public.pets
language plpgsql
security definer
set search_path = public
as $$
declare v public.pets%rowtype;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not exists (select 1 from public.pets where owner_id = auth.uid()) then
    return;
  end if;
  v := public._pet_tick(auth.uid());
  return next v;
end;
$$;

create or replace function public.pet_adopt(p_species text, p_name text)
returns public.pets
language plpgsql
security definer
set search_path = public
as $$
declare v public.pets%rowtype;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if exists (select 1 from public.pets where owner_id = auth.uid()) then
    raise exception 'PET_EXISTS';
  end if;
  if p_species not in ('dog', 'cat', 'tiger', 'bunny', 'panda') then
    raise exception 'INVALID_SPECIES';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 16 then
    raise exception 'INVALID_NAME';
  end if;

  insert into public.pets (owner_id, name, species)
  values (auth.uid(), btrim(p_name), p_species)
  returning * into v;
  return v;
end;
$$;

create or replace function public.pet_rename(p_name text)
returns public.pets
language plpgsql
security definer
set search_path = public
as $$
declare v public.pets%rowtype;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 16 then
    raise exception 'INVALID_NAME';
  end if;
  update public.pets set name = btrim(p_name)
  where owner_id = auth.uid()
  returning * into v;
  if not found then raise exception 'NO_PET'; end if;
  return v;
end;
$$;

-- Compra: debita da carteira e guarda no estoque. Devolve a quantidade em estoque.
create or replace function public.pet_buy_item(p_item_id text, p_qty integer default 1)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  it public.pet_items%rowtype;
  v_qty integer;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 20 then raise exception 'INVALID_QTY'; end if;
  if not exists (select 1 from public.pets where owner_id = auth.uid()) then
    raise exception 'NO_PET';
  end if;

  select * into it from public.pet_items where id = p_item_id and active;
  if not found then raise exception 'ITEM_NOT_FOUND'; end if;

  perform public._wallet_debit(
    auth.uid(),
    it.price_cents::bigint * p_qty,
    'Pet: ' || it.name || case when p_qty > 1 then ' x' || p_qty else '' end,
    'pet_item',
    it.id
  );

  insert into public.pet_inventory (owner_id, item_id, qty)
  values (auth.uid(), it.id, p_qty)
  on conflict (owner_id, item_id)
  do update set qty = public.pet_inventory.qty + excluded.qty
  returning qty into v_qty;

  return v_qty;
end;
$$;

-- Usa 1 do estoque. Recusa se o pet não precisa (não gasta o item).
create or replace function public.pet_use_item(p_item_id text)
returns public.pets
language plpgsql
security definer
set search_path = public
as $$
declare
  it public.pet_items%rowtype;
  v public.pets%rowtype;
  v_qty integer;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;

  select * into it from public.pet_items where id = p_item_id;
  if not found then raise exception 'ITEM_NOT_FOUND'; end if;

  select qty into v_qty from public.pet_inventory
  where owner_id = auth.uid() and item_id = it.id for update;
  if coalesce(v_qty, 0) < 1 then raise exception 'NO_STOCK'; end if;

  v := public._pet_tick(auth.uid());

  if (it.kind = 'food' and v.hunger >= 96)
     or (it.kind = 'bath' and v.hygiene >= 96)
     or (it.kind = 'toy' and v.happiness >= 96) then
    raise exception 'PET_NOT_NEEDED';
  end if;

  update public.pets set
    hunger    = least(100, greatest(0, v.hunger + it.hunger)),
    hygiene   = least(100, greatest(0, v.hygiene + it.hygiene)),
    happiness = least(100, greatest(0, v.happiness + it.happiness)),
    xp        = v.xp + it.xp
  where id = v.id
  returning * into v;

  update public.pet_inventory set qty = qty - 1
  where owner_id = auth.uid() and item_id = it.id;

  return v;
end;
$$;

-- ----------------------------------------------------------------- na LIVE
alter table public.lives add column if not exists pet jsonb;

-- Só o host altera lives.pet (a policy de update de lives é aberta)
create or replace function public.lives_guard_pet()
returns trigger
language plpgsql
as $$
begin
  if new.pet is distinct from old.pet and auth.uid() is distinct from old.host_id then
    new.pet := old.pet;
  end if;
  return new;
end;
$$;

drop trigger if exists lives_guard_pet on public.lives;
create trigger lives_guard_pet
  before update on public.lives
  for each row execute function public.lives_guard_pet();

create or replace function public.live_set_pet(p_live_id uuid, p_on boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.pets%rowtype;
  v_snap jsonb := null;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not exists (select 1 from public.lives where id = p_live_id and host_id = auth.uid()) then
    raise exception 'NOT_HOST';
  end if;

  if p_on then
    if not exists (select 1 from public.pets where owner_id = auth.uid()) then
      raise exception 'NO_PET';
    end if;
    v := public._pet_tick(auth.uid());
    v_snap := jsonb_build_object(
      'species', v.species,
      'name', v.name,
      'xp', v.xp,
      'hunger', v.hunger,
      'hygiene', v.hygiene,
      'happiness', v.happiness
    );
  end if;

  update public.lives set pet = v_snap where id = p_live_id;
  return v_snap;
end;
$$;

-- Permissões
revoke all on function public.pet_get() from public;
revoke all on function public.pet_adopt(text, text) from public;
revoke all on function public.pet_rename(text) from public;
revoke all on function public.pet_buy_item(text, integer) from public;
revoke all on function public.pet_use_item(text) from public;
revoke all on function public.live_set_pet(uuid, boolean) from public;
grant execute on function public.pet_get() to authenticated;
grant execute on function public.pet_adopt(text, text) to authenticated;
grant execute on function public.pet_rename(text) to authenticated;
grant execute on function public.pet_buy_item(text, integer) to authenticated;
grant execute on function public.pet_use_item(text) to authenticated;
grant execute on function public.live_set_pet(uuid, boolean) to authenticated;
