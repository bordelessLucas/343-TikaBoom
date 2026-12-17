-- Campos extras do cadastro (LGPD / KYC leve)
alter table public.profiles
  add column if not exists phone text,
  add column if not exists cpf text,
  add column if not exists birth_date date;

create unique index if not exists profiles_cpf_unique
  on public.profiles (cpf)
  where cpf is not null and length(cpf) > 0;

create index if not exists profiles_phone_idx
  on public.profiles (phone)
  where phone is not null;

-- Atualiza trigger para gravar metadados do signUp
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uname text;
  dname text;
  phone_raw text;
  cpf_raw text;
  birth_raw text;
  birth_parsed date;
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
  phone_raw := nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'phone', ''), '\D', '', 'g'), '');
  cpf_raw := nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'cpf', ''), '\D', '', 'g'), '');
  birth_raw := nullif(trim(coalesce(new.raw_user_meta_data->>'birth_date', '')), '');
  birth_parsed := null;
  if birth_raw is not null then
    begin
      birth_parsed := birth_raw::date;
    exception when others then
      birth_parsed := null;
    end;
  end if;

  insert into public.profiles (id, email, display_name, username, phone, cpf, birth_date)
  values (new.id, coalesce(new.email, ''), dname, uname, phone_raw, cpf_raw, birth_parsed);
  return new;
end;
$$;
