-- Ao criar notificação para OUTRO usuário (follow/like/comment), o INSERT passa
-- (actor_id = auth.uid()), mas o .select() do PostgREST exige política de SELECT.
-- Sem isso o cliente recebe 42501 mesmo com o insert válido.

drop policy if exists notifications_select on public.notifications;
create policy notifications_select
  on public.notifications for select to authenticated
  using (user_id = auth.uid() or actor_id = auth.uid());
