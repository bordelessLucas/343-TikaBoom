-- Galeria de áudios: som escolhido no post (estilo TikTok)
alter table public.posts
  add column if not exists sound_id text,
  add column if not exists sound_title text,
  add column if not exists sound_artist text,
  add column if not exists sound_url text;

create index if not exists posts_sound_id_idx on public.posts (sound_id)
  where sound_id is not null;
