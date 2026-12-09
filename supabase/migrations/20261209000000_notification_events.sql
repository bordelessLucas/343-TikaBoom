-- Eventos adicionais exibidos no centro de notificações e no push interno.
alter table public.notifications
  drop constraint if exists notifications_type_check;

alter table public.notifications
  add constraint notifications_type_check
  check (type in ('follow', 'like', 'comment', 'share', 'post', 'message'));

alter table public.notifications
  add column if not exists message_text text;
