-- Limpa objects órfãos do bucket `media` (Storage Supabase).
-- Rode no SQL Editor DEPOIS do desbloqueio Fair Use (sem HTTP 402).
-- Não apaga avatars/sounds/catalog.

-- 1) Contagem atual
select
  bucket_id,
  count(*) as objects,
  coalesce(round(sum((metadata->>'size')::numeric) / 1024 / 1024, 1), 0) as mb_approx
from storage.objects
group by bucket_id
order by objects desc;

-- 2) Preview: arquivos em `media` sem post apontando para o path
-- (URL pública típica: .../storage/v1/object/public/media/<path>)
with media_files as (
  select
    id,
    name as object_path,
    created_at,
    (metadata->>'size')::bigint as size_bytes
  from storage.objects
  where bucket_id = 'media'
),
referenced as (
  select distinct
    regexp_replace(media_url, '^.*/storage/v1/object/public/media/', '') as object_path
  from public.posts
  where media_url like '%/storage/v1/object/public/media/%'
),
orphans as (
  select m.*
  from media_files m
  left join referenced r on r.object_path = m.object_path
  where r.object_path is null
)
select count(*) as orphan_count,
       coalesce(round(sum(size_bytes) / 1024.0 / 1024.0, 1), 0) as orphan_mb
from orphans;

-- 3) APAGAR órfãos (descomente para executar de verdade)
-- with media_files as (
--   select id, name as object_path
--   from storage.objects
--   where bucket_id = 'media'
-- ),
-- referenced as (
--   select distinct
--     regexp_replace(media_url, '^.*/storage/v1/object/public/media/', '') as object_path
--   from public.posts
--   where media_url like '%/storage/v1/object/public/media/%'
-- ),
-- orphans as (
--   select m.id
--   from media_files m
--   left join referenced r on r.object_path = m.object_path
--   where r.object_path is null
-- )
-- delete from storage.objects
-- where id in (select id from orphans);

-- Nota: se posts antigos ainda usam URLs do Supabase Storage, eles NÃO entram como órfãos.
-- Novos posts com EXPO_PUBLIC_MEDIA_DRIVER=blob já usam *.public.blob.vercel-storage.com
-- e param de consumir cached egress do Supabase.
