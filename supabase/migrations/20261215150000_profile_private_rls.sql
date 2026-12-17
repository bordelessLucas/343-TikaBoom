-- Dados sensíveis fora do SELECT amplo de profiles.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.profile_private (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  phone text,
  cpf text,
  birth_date date,
  kyc_selfie_url text,
  kyc_status text not null default 'none'
    check (kyc_status in ('none', 'pending', 'submitted', 'verified', 'rejected')),
  kyc_submitted_at timestamptz,
  updated_at timestamptz not null default now()
);

create unique index if not exists profile_private_cpf_unique
  on public.profile_private (cpf)
  where cpf is not null and length(cpf) > 0;

create index if not exists profile_private_phone_idx
  on public.profile_private (phone)
  where phone is not null;

alter table public.profile_private enable row level security;

drop policy if exists profile_private_select_own on public.profile_private;
create policy profile_private_select_own
  on public.profile_private for select to authenticated
  using (user_id = auth.uid());

drop policy if exists profile_private_insert_own on public.profile_private;
create policy profile_private_insert_own
  on public.profile_private for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists profile_private_update_own on public.profile_private;
create policy profile_private_update_own
  on public.profile_private for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Migra o que já existir em profiles (se colunas existirem)
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'cpf'
  ) then
    insert into public.profile_private (user_id, phone, cpf, birth_date)
    select id, phone, cpf, birth_date
    from public.profiles
    where phone is not null or cpf is not null or birth_date is not null
    on conflict (user_id) do update set
      phone = coalesce(excluded.phone, profile_private.phone),
      cpf = coalesce(excluded.cpf, profile_private.cpf),
      birth_date = coalesce(excluded.birth_date, profile_private.birth_date),
      updated_at = now();
  end if;
end $$;

-- Remove colunas sensíveis do profiles público
alter table public.profiles drop column if exists phone;
alter table public.profiles drop column if exists cpf;
alter table public.profiles drop column if exists birth_date;

-- Trigger de novo usuário: só perfil público; private via app
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uname text;
  dname text;
begin
  uname := lower(coalesce(nullif(new.raw_user_meta_data->>'username', ''), split_part(new.email, '@', 1)));
  uname := regexp_replace(uname, '[^a-z0-9_]', '', 'g');
  if length(uname) < 1 then
    uname := 'user' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  while exists (select 1 from public.profiles where username = uname) loop
    uname := left(uname, 12) || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
  end loop;

  dname := coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), uname);

  insert into public.profiles (id, email, display_name, username)
  values (new.id, coalesce(new.email, ''), dname, uname);

  insert into public.profile_private (user_id, phone, cpf, birth_date)
  values (
    new.id,
    nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'phone', ''), '\D', '', 'g'), ''),
    nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'cpf', ''), '\D', '', 'g'), ''),
    case
      when coalesce(nullif(trim(new.raw_user_meta_data->>'birth_date'), ''), '') ~ '^\d{4}-\d{2}-\d{2}$'
        then (new.raw_user_meta_data->>'birth_date')::date
      else null
    end
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

-- Rate limit de cadastro (anti-spam) — chave = hash do e-mail
create table if not exists public.signup_rate_limits (
  email_hash text primary key,
  attempts integer not null default 0,
  window_started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.signup_rate_limits enable row level security;
-- Sem policies para authenticated: só via function security definer

create or replace function public.check_signup_rate_limit(p_email text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  h text;
  rec public.signup_rate_limits%rowtype;
  max_attempts constant int := 5;
  window_minutes constant int := 60;
begin
  if p_email is null or length(trim(p_email)) < 3 then
    return false;
  end if;
  h := encode(extensions.digest(lower(trim(p_email)), 'sha256'), 'hex');

  select * into rec from public.signup_rate_limits where email_hash = h for update;
  if not found then
    insert into public.signup_rate_limits (email_hash, attempts) values (h, 1);
    return true;
  end if;

  if rec.window_started_at < now() - make_interval(mins => window_minutes) then
    update public.signup_rate_limits
      set attempts = 1, window_started_at = now(), updated_at = now()
      where email_hash = h;
    return true;
  end if;

  if rec.attempts >= max_attempts then
    return false;
  end if;

  update public.signup_rate_limits
    set attempts = attempts + 1, updated_at = now()
    where email_hash = h;
  return true;
end;
$$;

grant execute on function public.check_signup_rate_limit(text) to anon, authenticated;

-- Storage bucket para selfie KYC (privado)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'kyc',
  'kyc',
  false,
  5242880,
  array['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists kyc_select_own on storage.objects;
create policy kyc_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'kyc' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists kyc_insert_own on storage.objects;
create policy kyc_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'kyc' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists kyc_update_own on storage.objects;
create policy kyc_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'kyc' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists kyc_delete_own on storage.objects;
create policy kyc_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'kyc' and (storage.foldername(name))[1] = auth.uid()::text);
