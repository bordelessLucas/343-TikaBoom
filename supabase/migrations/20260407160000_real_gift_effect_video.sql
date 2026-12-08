-- Vídeo de efeito para presentes físicos (igual live_gifts).
-- Sem vídeo, o app usa animação do ícone/emoji na live.
alter table public.real_gift_catalog
  add column if not exists video_url text,
  add column if not exists video_path text;
