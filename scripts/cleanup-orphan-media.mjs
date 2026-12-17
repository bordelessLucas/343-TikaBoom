/**
 * Lista (e opcionalmente apaga) objects órfãos no bucket `media`.
 *
 * Uso:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/cleanup-orphan-media.mjs
 *   ... node scripts/cleanup-orphan-media.mjs --delete
 *
 * Requer projeto Supabase DESBLOQUEADO (sem HTTP 402).
 */
import { createClient } from '@supabase/supabase-js';

const url = (process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL || '').trim();
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const doDelete = process.argv.includes('--delete');

if (!url || !key) {
  console.error('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });

function pathFromMediaUrl(mediaUrl) {
  const marker = '/storage/v1/object/public/media/';
  const i = mediaUrl.indexOf(marker);
  if (i === -1) return null;
  return decodeURIComponent(mediaUrl.slice(i + marker.length).split('?')[0]);
}

async function listAllMedia() {
  const out = [];
  let offset = 0;
  const limit = 100;
  for (;;) {
    const { data, error } = await supabase.storage.from('media').list('', {
      limit,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });
    if (error) throw error;
    if (!data?.length) break;

    // list('') só retorna raiz; percorre pastas de usuário
    for (const entry of data) {
      if (entry.id == null && entry.name) {
        // pasta (uid)
        let nestedOffset = 0;
        for (;;) {
          const nested = await supabase.storage.from('media').list(entry.name, {
            limit,
            offset: nestedOffset,
            sortBy: { column: 'name', order: 'asc' },
          });
          if (nested.error) throw nested.error;
          if (!nested.data?.length) break;
          for (const f of nested.data) {
            if (f.id != null) {
              out.push({ path: `${entry.name}/${f.name}`, size: f.metadata?.size || 0 });
            }
          }
          if (nested.data.length < limit) break;
          nestedOffset += limit;
        }
      } else if (entry.id != null) {
        out.push({ path: entry.name, size: entry.metadata?.size || 0 });
      }
    }
    if (data.length < limit) break;
    offset += limit;
  }
  return out;
}

async function referencedPaths() {
  const paths = new Set();
  let from = 0;
  const page = 1000;
  for (;;) {
    const { data, error } = await supabase
      .from('posts')
      .select('media_url')
      .range(from, from + page - 1);
    if (error) throw error;
    if (!data?.length) break;
    for (const row of data) {
      const p = pathFromMediaUrl(String(row.media_url || ''));
      if (p) paths.add(p);
    }
    if (data.length < page) break;
    from += page;
  }
  return paths;
}

const files = await listAllMedia();
const refs = await referencedPaths();
const orphans = files.filter((f) => !refs.has(f.path));
const orphanBytes = orphans.reduce((s, f) => s + Number(f.size || 0), 0);

console.log(`media objects: ${files.length}`);
console.log(`referenced:    ${refs.size}`);
console.log(`orphans:       ${orphans.length} (~${(orphanBytes / 1024 / 1024).toFixed(1)} MB)`);

if (!doDelete) {
  console.log('\nDry-run. Para apagar: adicione --delete');
  orphans.slice(0, 30).forEach((o) => console.log(' -', o.path));
  if (orphans.length > 30) console.log(` ... +${orphans.length - 30} more`);
  process.exit(0);
}

const chunk = 50;
let removed = 0;
for (let i = 0; i < orphans.length; i += chunk) {
  const batch = orphans.slice(i, i + chunk).map((o) => o.path);
  const { error } = await supabase.storage.from('media').remove(batch);
  if (error) {
    console.error('remove failed', error.message);
    process.exit(1);
  }
  removed += batch.length;
  console.log(`removed ${removed}/${orphans.length}`);
}

console.log('done');
