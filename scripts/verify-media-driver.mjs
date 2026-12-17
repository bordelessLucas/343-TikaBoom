/**
 * Smoke test local do driver de mídia (sem rede).
 * node scripts/verify-media-driver.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const uploadSrc = fs.readFileSync(path.join(root, 'src/lib/storageUpload.ts'), 'utf8');
const postsSrc = fs.readFileSync(path.join(root, 'src/services/postsService.ts'), 'utf8');
const fnSrc = fs.readFileSync(path.join(root, 'supabase/functions/media-upload/index.ts'), 'utf8');
const envExample = fs.readFileSync(path.join(root, '.env.example'), 'utf8');

const checks = [
  ['storageUpload has blob driver', uploadSrc.includes("mediaDriver()") && uploadSrc.includes('uploadViaVercelBlob')],
  ['storageUpload calls media-upload function', uploadSrc.includes('/functions/v1/media-upload')],
  ['postsService still uses uploadLocalFile media', postsSrc.includes("bucket: 'media'")],
  ['edge function generates client token', fnSrc.includes('generateClientTokenFromReadWriteToken')],
  ['edge function requires auth', fnSrc.includes('getUser()')],
  ['.env.example documents MEDIA_DRIVER', envExample.includes('EXPO_PUBLIC_MEDIA_DRIVER')],
  ['cleanup SQL exists', fs.existsSync(path.join(root, 'scripts/cleanup-orphan-media.sql'))],
  ['cleanup JS exists', fs.existsSync(path.join(root, 'scripts/cleanup-orphan-media.mjs'))],
];

let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? 'OK' : 'FAIL'}  ${name}`);
  if (!ok) failed += 1;
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}

console.log('\nAll media-driver smoke checks passed.');
console.log('Full E2E still needs: Supabase unlocked + BLOB_READ_WRITE_TOKEN on media-upload.');
