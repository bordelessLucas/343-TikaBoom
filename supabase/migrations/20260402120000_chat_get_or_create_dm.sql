-- DM 1:1 sem chicken-and-egg de RLS:
-- chats_select exige ser participant, mas para virar participant o chat precisa existir.
-- Função security definer cria chat + participants atomicamente.

-- Garante policies de insert permissivas (authenticated)
drop policy if exists chats_insert on public.chats;
create policy chats_insert on public.chats
  for insert to authenticated
  with check (auth.uid() is not null);

drop policy if exists chat_participants_insert on public.chat_participants;
create policy chat_participants_insert on public.chat_participants
  for insert to authenticated
  with check (auth.uid() is not null);

create or replace function public.get_or_create_dm(other_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  cid text;
  a text;
  b text;
begin
  if me is null then
    raise exception 'Não autenticado';
  end if;

  if other_user_id is null then
    raise exception 'Usuário inválido';
  end if;

  if other_user_id = me then
    raise exception 'Não é possível abrir chat consigo mesmo';
  end if;

  if not exists (select 1 from public.profiles where id = me) then
    raise exception 'Seu perfil não foi encontrado';
  end if;
  if not exists (select 1 from public.profiles where id = other_user_id) then
    raise exception 'Perfil do usuário não encontrado';
  end if;

  a := least(me::text, other_user_id::text);
  b := greatest(me::text, other_user_id::text);
  cid := a || '_' || b;

  insert into public.chats (id)
  values (cid)
  on conflict (id) do nothing;

  insert into public.chat_participants (chat_id, user_id, unread_count)
  values
    (cid, me, 0),
    (cid, other_user_id, 0)
  on conflict (chat_id, user_id) do nothing;

  return cid;
end;
$$;

revoke all on function public.get_or_create_dm(uuid) from public;
grant execute on function public.get_or_create_dm(uuid) to authenticated;
