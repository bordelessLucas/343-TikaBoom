-- Crédito de atribuição (ex.: SoundFreely exige mostrar a linha `credit` no post)
alter table public.posts
  add column if not exists sound_credit text;
