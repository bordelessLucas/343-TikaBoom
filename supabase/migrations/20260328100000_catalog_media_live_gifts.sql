-- Fotos dos presentes reais, presentes de live com vídeo (admin) e envio de músicas pelos usuários.
-- Depende de: 20260327100000_admin_catalogs.sql (is_app_admin, sounds, real_gift_catalog)

-- ---------------------------------------------------------------------------
-- 1) Bucket "catalog": fotos e vídeos de presentes (leitura pública, só admin escreve)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'catalog', 'catalog', true, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime']
)
on conflict (id) do nothing;

drop policy if exists catalog_public_read on storage.objects;
create policy catalog_public_read
  on storage.objects for select
  using (bucket_id = 'catalog');

drop policy if exists catalog_admin_insert on storage.objects;
create policy catalog_admin_insert
  on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog' and public.is_app_admin());

drop policy if exists catalog_admin_update on storage.objects;
create policy catalog_admin_update
  on storage.objects for update to authenticated
  using (bucket_id = 'catalog' and public.is_app_admin());

drop policy if exists catalog_admin_delete on storage.objects;
create policy catalog_admin_delete
  on storage.objects for delete to authenticated
  using (bucket_id = 'catalog' and public.is_app_admin());

-- ---------------------------------------------------------------------------
-- 2) Foto dos presentes reais
-- ---------------------------------------------------------------------------
alter table public.real_gift_catalog
  add column if not exists image_url text,
  add column if not exists image_path text;

-- ---------------------------------------------------------------------------
-- 3) Presentes de live (com vídeo de efeito) cadastrados pelo admin
--    price = moedas (1 moeda = R$ 0,01), igual ao catálogo local
-- ---------------------------------------------------------------------------
create table if not exists public.live_gifts (
  id text primary key,
  name text not null check (length(trim(name)) > 0),
  price integer not null check (price > 0),
  image_url text not null,
  image_path text,
  video_url text not null,
  video_path text,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.live_gifts enable row level security;

drop policy if exists live_gifts_select on public.live_gifts;
create policy live_gifts_select
  on public.live_gifts for select to authenticated
  using (active or public.is_app_admin());

drop policy if exists live_gifts_admin_insert on public.live_gifts;
create policy live_gifts_admin_insert
  on public.live_gifts for insert to authenticated
  with check (public.is_app_admin());

drop policy if exists live_gifts_admin_update on public.live_gifts;
create policy live_gifts_admin_update
  on public.live_gifts for update to authenticated
  using (public.is_app_admin())
  with check (public.is_app_admin());

drop policy if exists live_gifts_admin_delete on public.live_gifts;
create policy live_gifts_admin_delete
  on public.live_gifts for delete to authenticated
  using (public.is_app_admin());

drop trigger if exists live_gifts_updated_at on public.live_gifts;
create trigger live_gifts_updated_at
  before update on public.live_gifts
  for each row execute function public.touch_catalog_updated_at();

do $$
begin
  alter publication supabase_realtime add table public.live_gifts;
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 4) Usuários comuns podem enviar músicas (aparecem no catálogo de todos)
--    Admin continua podendo desativar/excluir qualquer uma.
-- ---------------------------------------------------------------------------
alter table public.sounds
  add column if not exists uploader_name text;

-- Usuário só cria linhas dele, apontando para a própria pasta de arquivos
drop policy if exists sounds_user_insert on public.sounds;
create policy sounds_user_insert
  on public.sounds for insert to authenticated
  with check (
    created_by = auth.uid()
    and active
    and storage_path like ('users/' || auth.uid()::text || '/%')
  );

-- Usuário pode apagar o que ele mesmo enviou
drop policy if exists sounds_user_delete on public.sounds;
create policy sounds_user_delete
  on public.sounds for delete to authenticated
  using (created_by = auth.uid());

-- Arquivos: cada usuário escreve/apaga só em users/<seu-id>/
drop policy if exists sounds_user_upload on storage.objects;
create policy sounds_user_upload
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'sounds'
    and (storage.foldername(name))[1] = 'users'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

drop policy if exists sounds_user_delete_obj on storage.objects;
create policy sounds_user_delete_obj
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'sounds'
    and (storage.foldername(name))[1] = 'users'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

-- Limite por usuário (anti-abuso) + nome de quem enviou preenchido pelo servidor
create or replace function public.sounds_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_app_admin() then
    if (select count(*) from public.sounds where created_by = auth.uid()) >= 20 then
      raise exception 'SOUND_LIMIT';
    end if;
  end if;

  if new.created_by is not null then
    select coalesce(nullif(trim(display_name), ''), username)
      into new.uploader_name
      from public.profiles
     where id = new.created_by;
  end if;

  return new;
end;
$$;

drop trigger if exists sounds_before_insert on public.sounds;
create trigger sounds_before_insert
  before insert on public.sounds
  for each row execute function public.sounds_before_insert();
