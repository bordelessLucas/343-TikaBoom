-- Painel Admin: catálogo de Presentes Reais + biblioteca de Sons editáveis pelo admin.
-- Tudo vai para o Realtime: quando o admin altera, todos os apps conectados atualizam sozinhos.

-- ---------------------------------------------------------------------------
-- 1) Admins (ninguém promove a si mesmo pelo app: sem policy de insert/update/delete)
-- ---------------------------------------------------------------------------
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.app_admins enable row level security;

drop policy if exists app_admins_select_own on public.app_admins;
create policy app_admins_select_own
  on public.app_admins for select to authenticated
  using (user_id = auth.uid());

create or replace function public.is_app_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid());
$$;

grant execute on function public.is_app_admin() to authenticated;

-- Para tornar alguém admin, rode no SQL editor (troque pelo email da conta no app):
--   insert into public.app_admins (user_id)
--   select id from auth.users where email = 'SEU_EMAIL_AQUI'
--   on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 2) Catálogo de Presentes Reais
-- ---------------------------------------------------------------------------
create table if not exists public.real_gift_catalog (
  id text primary key,
  name text not null check (length(trim(name)) > 0),
  category text not null
    check (category in ('camisa', 'calca', 'tenis', 'moletom', 'bone', 'acessorio')),
  price_cents integer not null check (price_cents >= 0),
  emoji text not null default '🎁',
  swatch text not null default '#2B2D42',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.real_gift_catalog enable row level security;

-- Todos veem os itens ativos; admin vê tudo e é o único que escreve
drop policy if exists real_gift_catalog_select on public.real_gift_catalog;
create policy real_gift_catalog_select
  on public.real_gift_catalog for select to authenticated
  using (active or public.is_app_admin());

drop policy if exists real_gift_catalog_admin_insert on public.real_gift_catalog;
create policy real_gift_catalog_admin_insert
  on public.real_gift_catalog for insert to authenticated
  with check (public.is_app_admin());

drop policy if exists real_gift_catalog_admin_update on public.real_gift_catalog;
create policy real_gift_catalog_admin_update
  on public.real_gift_catalog for update to authenticated
  using (public.is_app_admin())
  with check (public.is_app_admin());

drop policy if exists real_gift_catalog_admin_delete on public.real_gift_catalog;
create policy real_gift_catalog_admin_delete
  on public.real_gift_catalog for delete to authenticated
  using (public.is_app_admin());

insert into public.real_gift_catalog (id, name, category, price_cents, emoji, swatch, sort_order) values
  ('camisa_basica',    'Camisa Básica',     'camisa',    7990,  '👕', '#2B2D42', 1),
  ('camisa_oversized', 'Camisa Oversized',  'camisa',    11990, '👕', '#3A0CA3', 2),
  ('camisa_tikaboom',  'Camisa TikaBoom',   'camisa',    12990, '⚡', '#1B4332', 3),
  ('calca_jeans',      'Calça Jeans',       'calca',     17990, '👖', '#1D3557', 4),
  ('calca_jogger',     'Calça Jogger',      'calca',     15990, '👖', '#343A40', 5),
  ('calca_cargo',      'Calça Cargo',       'calca',     18990, '👖', '#5F6F52', 6),
  ('tenis_casual',     'Tênis Casual',      'tenis',     24990, '👟', '#E5383B', 7),
  ('tenis_corrida',    'Tênis de Corrida',  'tenis',     29990, '👟', '#0077B6', 8),
  ('tenis_skate',      'Tênis Skate',       'tenis',     27990, '🛹', '#6A4C93', 9),
  ('moletom_canguru',  'Moletom Canguru',   'moletom',   19990, '🧥', '#495057', 10),
  ('moletom_zip',      'Moletom com Zíper', 'moletom',   21990, '🧥', '#7B2CBF', 11),
  ('bone_aba_reta',    'Boné Aba Reta',     'bone',      6990,  '🧢', '#FF6B35', 12),
  ('bone_trucker',     'Boné Trucker',      'bone',      5990,  '🧢', '#2A9D8F', 13),
  ('mochila',          'Mochila',           'acessorio', 15990, '🎒', '#264653', 14),
  ('relogio',          'Relógio',           'acessorio', 19990, '⌚', '#8D99AE', 15),
  ('oculos',           'Óculos de Sol',     'acessorio', 12990, '🕶️', '#212529', 16)
on conflict (id) do nothing;

-- O pedido SEMPRE usa nome/categoria/preço do catálogo do servidor (o app não decide o preço)
create or replace function public.real_gift_orders_apply_catalog()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.real_gift_catalog%rowtype;
begin
  select * into v from public.real_gift_catalog where id = new.item_id and active;
  if not found then
    raise exception 'ITEM_UNAVAILABLE';
  end if;
  new.item_name := v.name;
  new.category := v.category;
  new.price_cents := v.price_cents;
  return new;
end;
$$;

drop trigger if exists real_gift_orders_apply_catalog on public.real_gift_orders;
create trigger real_gift_orders_apply_catalog
  before insert on public.real_gift_orders
  for each row execute function public.real_gift_orders_apply_catalog();

-- ---------------------------------------------------------------------------
-- 3) Biblioteca de Sons
-- ---------------------------------------------------------------------------
create table if not exists public.sounds (
  id text primary key,
  title text not null check (length(trim(title)) > 0),
  artist text not null default '',
  category text not null default 'pop'
    check (category in ('trending', 'pop', 'chill', 'energy', 'epic', 'dance')),
  duration integer not null default 0,
  url text not null,
  storage_path text,
  color text not null default '#7B2FFF',
  emoji text not null default '🎵',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.sounds enable row level security;

drop policy if exists sounds_select on public.sounds;
create policy sounds_select
  on public.sounds for select to authenticated
  using (active or public.is_app_admin());

drop policy if exists sounds_admin_insert on public.sounds;
create policy sounds_admin_insert
  on public.sounds for insert to authenticated
  with check (public.is_app_admin());

drop policy if exists sounds_admin_update on public.sounds;
create policy sounds_admin_update
  on public.sounds for update to authenticated
  using (public.is_app_admin())
  with check (public.is_app_admin());

drop policy if exists sounds_admin_delete on public.sounds;
create policy sounds_admin_delete
  on public.sounds for delete to authenticated
  using (public.is_app_admin());

insert into public.sounds (id, title, artist, category, duration, url, color, emoji, sort_order) values
  ('sh-1',  'Boom Boom Tika', 'SoundHelix', 'trending', 360, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',  '#FF2D75', '🔥', 1),
  ('sh-2',  'Neon Nights',    'SoundHelix', 'dance',    330, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',  '#7B2FFF', '🌃', 2),
  ('sh-3',  'Verão Eterno',   'SoundHelix', 'pop',      300, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3',  '#FFB020', '☀️', 3),
  ('sh-4',  'Pulse',          'SoundHelix', 'energy',   320, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3',  '#00C2FF', '⚡', 4),
  ('sh-5',  'Slow Motion',    'SoundHelix', 'chill',    340, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3',  '#3DDC97', '🌿', 5),
  ('sh-6',  'Cinematic Rise', 'SoundHelix', 'epic',     310, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-6.mp3',  '#FF5C39', '🎬', 6),
  ('sh-7',  'Groove do Dia',  'SoundHelix', 'pop',      350, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-7.mp3',  '#FF77E9', '💃', 7),
  ('sh-8',  'Festa Total',    'SoundHelix', 'dance',    370, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-8.mp3',  '#E91E63', '🎉', 8),
  ('sh-9',  'Madrugada',      'SoundHelix', 'chill',    330, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-9.mp3',  '#5C6BC0', '🌙', 9),
  ('sh-10', 'Ritmo Quente',   'SoundHelix', 'trending', 345, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-10.mp3', '#FF3D00', '🥁', 10),
  ('sh-11', 'Ondas',          'SoundHelix', 'chill',    360, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-11.mp3', '#26C6DA', '🌊', 11),
  ('sh-12', 'Heroico',        'SoundHelix', 'epic',     300, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-12.mp3', '#FFC107', '🦸', 12),
  ('sh-13', 'Turbo',          'SoundHelix', 'energy',   320, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-13.mp3', '#00E676', '🚀', 13),
  ('sh-14', 'Pista Cheia',    'SoundHelix', 'dance',    335, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-14.mp3', '#AA00FF', '🪩', 14),
  ('sh-15', 'Viral Beat',     'SoundHelix', 'trending', 310, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-15.mp3', '#FF1744', '📈', 15),
  ('sh-16', 'Brisa Leve',     'SoundHelix', 'pop',      325, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-16.mp3', '#F48FB1', '🌸', 16),
  ('sh-17', 'Final Boss',     'SoundHelix', 'epic',     315, 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-17.mp3', '#D500F9', '👑', 17)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 4) Storage: bucket público "sounds" (só admin envia/apaga arquivos)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'sounds', 'sounds', true, 31457280,
  array['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/aac', 'audio/x-m4a', 'audio/m4a',
        'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm']
)
on conflict (id) do nothing;

drop policy if exists sounds_public_read on storage.objects;
create policy sounds_public_read
  on storage.objects for select
  using (bucket_id = 'sounds');

drop policy if exists sounds_admin_upload on storage.objects;
create policy sounds_admin_upload
  on storage.objects for insert to authenticated
  with check (bucket_id = 'sounds' and public.is_app_admin());

drop policy if exists sounds_admin_update_obj on storage.objects;
create policy sounds_admin_update_obj
  on storage.objects for update to authenticated
  using (bucket_id = 'sounds' and public.is_app_admin());

drop policy if exists sounds_admin_delete_obj on storage.objects;
create policy sounds_admin_delete_obj
  on storage.objects for delete to authenticated
  using (bucket_id = 'sounds' and public.is_app_admin());

-- ---------------------------------------------------------------------------
-- 5) updated_at + Realtime
-- ---------------------------------------------------------------------------
create or replace function public.touch_catalog_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists real_gift_catalog_updated_at on public.real_gift_catalog;
create trigger real_gift_catalog_updated_at
  before update on public.real_gift_catalog
  for each row execute function public.touch_catalog_updated_at();

drop trigger if exists sounds_updated_at on public.sounds;
create trigger sounds_updated_at
  before update on public.sounds
  for each row execute function public.touch_catalog_updated_at();

do $$
begin
  alter publication supabase_realtime add table public.real_gift_catalog;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.sounds;
exception when duplicate_object then null;
end $$;
