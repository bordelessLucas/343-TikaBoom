import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pass = fs.readFileSync(path.join(root, 'docs', '.db-password.tmp'), 'utf8').trim();
const pooler = fs.readFileSync(path.join(root, 'supabase', '.temp', 'pooler-url'), 'utf8').trim();
const sql = fs.readFileSync(
  path.join(root, 'supabase', 'migrations', '20261215150000_profile_private_rls.sql'),
  'utf8'
);

const conn = pooler.replace(
  'postgresql://postgres.qdmbhclaqorvoogzwqze@',
  `postgresql://postgres.qdmbhclaqorvoogzwqze:${encodeURIComponent(pass)}@`
);

const client = new pg.Client({ connectionString: conn, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  await client.query(sql);
  const check = await client.query(`
    select
      to_regclass('public.profile_private') as profile_private,
      to_regclass('public.signup_rate_limits') as signup_rate_limits,
      exists(
        select 1 from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'check_signup_rate_limit'
      ) as rate_fn,
      exists(select 1 from storage.buckets where id = 'kyc') as kyc_bucket
  `);
  const left = await client.query(`
    select column_name
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name in ('cpf', 'phone', 'birth_date')
    order by 1
  `);
  await client.query(`
    insert into supabase_migrations.schema_migrations (version)
    values ('20261215150000')
    on conflict do nothing
  `);
  console.log('migration_ok', JSON.stringify(check.rows[0]));
  console.log('sensitive_cols_left', JSON.stringify(left.rows.map((r) => r.column_name)));
} catch (e) {
  console.error('migration_fail', e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
