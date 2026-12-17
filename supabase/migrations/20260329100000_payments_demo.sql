-- Dep├│sitos (Pix/cart├úo), conta de saque e saques com aprova├º├úo do admin.
-- MODO DEMONSTRA├ç├âO: enquanto app_settings.payment_mode = 'demo', o pr├│prio app consegue "confirmar"
-- um dep├│sito de teste. Quando o gateway real entrar:
--   1) update public.app_settings set value = 'live' where key = 'payment_mode';
--   2) uma Edge Function (service_role) cria a cobran├ºa no gateway e grava em wallet_deposits;
--   3) o webhook do gateway chama public.wallet_confirm_deposit(<id>, <ref do gateway>).
-- Depende de: 20260326100000_wallet.sql e 20260327100000_admin_catalogs.sql (is_app_admin).

-- ---------------------------------------------------------------------------
-- 1) Configura├º├úo do app + modo de pagamento
-- ---------------------------------------------------------------------------
create table if not exists public.app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;

drop policy if exists app_settings_select on public.app_settings;
create policy app_settings_select
  on public.app_settings for select to authenticated using (true);

drop policy if exists app_settings_admin_write on public.app_settings;
create policy app_settings_admin_write
  on public.app_settings for all to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());

insert into public.app_settings (key, value) values ('payment_mode', 'demo')
on conflict (key) do nothing;

create or replace function public.payment_mode()
returns text
language sql
security definer
stable
set search_path = public
as $$
  select coalesce((select value from public.app_settings where key = 'payment_mode'), 'demo');
$$;

grant execute on function public.payment_mode() to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Dep├│sitos
-- ---------------------------------------------------------------------------
create table if not exists public.wallet_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  method text not null check (method in ('pix', 'card')),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'failed', 'expired')),
  provider text not null default 'demo',
  provider_ref text,
  pix_code text,
  pix_expires_at timestamptz,
  card_brand text,
  card_last4 text check (card_last4 is null or card_last4 ~ '^[0-9]{4}$'),
  failure_reason text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists wallet_deposits_user_idx
  on public.wallet_deposits (user_id, created_at desc);

alter table public.wallet_deposits enable row level security;

drop policy if exists wallet_deposits_select on public.wallet_deposits;
create policy wallet_deposits_select
  on public.wallet_deposits for select to authenticated
  using (user_id = auth.uid() or public.is_app_admin());

-- Confirma o dep├│sito e credita o saldo. S├ô servidor (webhook do gateway / service_role).
create or replace function public.wallet_confirm_deposit(
  p_deposit_id uuid,
  p_provider_ref text default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.wallet_deposits%rowtype;
begin
  select * into d from public.wallet_deposits where id = p_deposit_id for update;
  if not found then
    raise exception 'DEPOSIT_NOT_FOUND';
  end if;

  if d.status <> 'pending' then
    return d.status;
  end if;

  if d.pix_expires_at is not null and d.pix_expires_at < now() then
    update public.wallet_deposits set status = 'expired' where id = d.id;
    return 'expired';
  end if;

  perform public.wallet_credit(
    d.user_id,
    d.amount_cents,
    case
      when d.method = 'pix' then 'Dep├│sito via Pix'
      else 'Dep├│sito no cart├úo final ' || coalesce(d.card_last4, '----')
    end,
    'deposit',
    d.id::text
  );

  update public.wallet_deposits
     set status = 'paid', paid_at = now(), provider_ref = coalesce(p_provider_ref, provider_ref)
   where id = d.id;

  return 'paid';
end;
$$;

revoke all on function public.wallet_confirm_deposit(uuid, text) from public, anon, authenticated;
grant execute on function public.wallet_confirm_deposit(uuid, text) to service_role;

-- Cria um dep├│sito de TESTE (s├│ funciona em modo demo)
create or replace function public.wallet_create_deposit(
  p_amount_cents bigint,
  p_method text,
  p_pix_code text default null,
  p_card_brand text default null,
  p_card_last4 text default null
)
returns public.wallet_deposits
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.wallet_deposits;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if public.payment_mode() <> 'demo' then
    raise exception 'USE_GATEWAY';
  end if;
  if p_method not in ('pix', 'card') then
    raise exception 'INVALID_METHOD';
  end if;
  -- limites por dep├│sito: R$ 5,00 a R$ 5.000,00
  if p_amount_cents is null or p_amount_cents < 500 or p_amount_cents > 500000 then
    raise exception 'INVALID_AMOUNT';
  end if;

  insert into public.wallet_deposits
    (user_id, amount_cents, method, provider, pix_code, pix_expires_at, card_brand, card_last4)
  values (
    auth.uid(), p_amount_cents, p_method, 'demo',
    case when p_method = 'pix' then p_pix_code end,
    case when p_method = 'pix' then now() + interval '30 minutes' end,
    case when p_method = 'card' then p_card_brand end,
    case when p_method = 'card' then p_card_last4 end
  )
  returning * into v_row;

  return v_row;
end;
$$;

-- Confirma (ou recusa) o dep├│sito de teste do pr├│prio usu├írio
create or replace function public.wallet_demo_settle_deposit(
  p_deposit_id uuid,
  p_approve boolean default true,
  p_reason text default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.wallet_deposits%rowtype;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if public.payment_mode() <> 'demo' then
    raise exception 'DEMO_DISABLED';
  end if;

  select * into d from public.wallet_deposits
   where id = p_deposit_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'DEPOSIT_NOT_FOUND';
  end if;

  if d.status <> 'pending' then
    return d.status;
  end if;

  if not p_approve then
    update public.wallet_deposits
       set status = 'failed', failure_reason = coalesce(p_reason, 'Pagamento recusado')
     where id = d.id;
    return 'failed';
  end if;

  return public.wallet_confirm_deposit(d.id, 'demo');
end;
$$;

grant execute on function public.wallet_create_deposit(bigint, text, text, text, text) to authenticated;
grant execute on function public.wallet_demo_settle_deposit(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Conta para receber saques (chave Pix do usu├írio)
-- ---------------------------------------------------------------------------
create table if not exists public.payout_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  pix_key_type text not null check (pix_key_type in ('cpf', 'phone', 'email', 'random')),
  pix_key text not null check (length(trim(pix_key)) > 0),
  holder_name text not null check (length(trim(holder_name)) > 1),
  holder_document text,
  updated_at timestamptz not null default now()
);

alter table public.payout_accounts enable row level security;

drop policy if exists payout_accounts_select_own on public.payout_accounts;
create policy payout_accounts_select_own
  on public.payout_accounts for select to authenticated using (user_id = auth.uid());

drop policy if exists payout_accounts_insert_own on public.payout_accounts;
create policy payout_accounts_insert_own
  on public.payout_accounts for insert to authenticated with check (user_id = auth.uid());

drop policy if exists payout_accounts_update_own on public.payout_accounts;
create policy payout_accounts_update_own
  on public.payout_accounts for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists payout_accounts_delete_own on public.payout_accounts;
create policy payout_accounts_delete_own
  on public.payout_accounts for delete to authenticated using (user_id = auth.uid());

drop trigger if exists payout_accounts_updated_at on public.payout_accounts;
create trigger payout_accounts_updated_at
  before update on public.payout_accounts
  for each row execute function public.touch_catalog_updated_at();

-- ---------------------------------------------------------------------------
-- 4) Saques (o valor fica reservado na hora; o admin libera ou recusa)
-- ---------------------------------------------------------------------------
create table if not exists public.wallet_withdrawals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  -- c├│pia da conta no momento do pedido (se o usu├írio trocar a chave depois, o pedido n├úo muda)
  pix_key_type text not null,
  pix_key text not null,
  holder_name text not null,
  holder_document text,
  reject_reason text,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists wallet_withdrawals_user_idx
  on public.wallet_withdrawals (user_id, created_at desc);
create index if not exists wallet_withdrawals_status_idx
  on public.wallet_withdrawals (status, created_at desc);

alter table public.wallet_withdrawals enable row level security;

drop policy if exists wallet_withdrawals_select_own on public.wallet_withdrawals;
create policy wallet_withdrawals_select_own
  on public.wallet_withdrawals for select to authenticated
  using (user_id = auth.uid() or public.is_app_admin());

-- Pede um saque: s├│ at├® o saldo dispon├¡vel. Reserva o valor imediatamente.
create or replace function public.wallet_request_withdrawal(p_amount_cents bigint)
returns public.wallet_withdrawals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_acc public.payout_accounts%rowtype;
  v_bal bigint;
  v_pending int;
  v_w public.wallet_withdrawals;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  select * into v_acc from public.payout_accounts where user_id = auth.uid();
  if not found then
    raise exception 'NO_PAYOUT_ACCOUNT';
  end if;

  select count(*) into v_pending
    from public.wallet_withdrawals where user_id = auth.uid() and status = 'pending';
  if v_pending >= 3 then
    raise exception 'TOO_MANY_PENDING';
  end if;

  insert into public.wallets (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  select balance_cents into v_bal from public.wallets where user_id = auth.uid() for update;

  if v_bal < p_amount_cents then
    raise exception 'INSUFFICIENT_FUNDS';
  end if;

  v_bal := v_bal - p_amount_cents;
  update public.wallets set balance_cents = v_bal, updated_at = now() where user_id = auth.uid();

  insert into public.wallet_withdrawals
    (user_id, amount_cents, pix_key_type, pix_key, holder_name, holder_document)
  values
    (auth.uid(), p_amount_cents, v_acc.pix_key_type, v_acc.pix_key, v_acc.holder_name, v_acc.holder_document)
  returning * into v_w;

  insert into public.wallet_transactions
    (user_id, type, amount_cents, balance_after_cents, description, ref_type, ref_id)
  values
    (auth.uid(), 'withdrawal', -p_amount_cents, v_bal, 'Saque via Pix (em an├ílise)', 'withdrawal', v_w.id::text);

  return v_w;
end;
$$;

-- Devolve o valor de um saque ao saldo (cancelamento ou recusa)
create or replace function public._wallet_refund_withdrawal(p_w public.wallet_withdrawals, p_desc text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bal bigint;
begin
  insert into public.wallets (user_id) values (p_w.user_id) on conflict (user_id) do nothing;
  update public.wallets
     set balance_cents = balance_cents + p_w.amount_cents, updated_at = now()
   where user_id = p_w.user_id
  returning balance_cents into v_bal;

  insert into public.wallet_transactions
    (user_id, type, amount_cents, balance_after_cents, description, ref_type, ref_id)
  values
    (p_w.user_id, 'refund', p_w.amount_cents, v_bal, p_desc, 'withdrawal', p_w.id::text);
end;
$$;

revoke all on function public._wallet_refund_withdrawal(public.wallet_withdrawals, text)
  from public, anon, authenticated;

-- Usu├írio cancela um saque que ainda est├í em an├ílise
create or replace function public.wallet_cancel_withdrawal(p_id uuid)
returns public.wallet_withdrawals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_w public.wallet_withdrawals;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_w from public.wallet_withdrawals
   where id = p_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'WITHDRAWAL_NOT_FOUND';
  end if;
  if v_w.status <> 'pending' then
    raise exception 'NOT_PENDING';
  end if;

  update public.wallet_withdrawals set status = 'cancelled', reviewed_at = now()
   where id = v_w.id returning * into v_w;

  perform public._wallet_refund_withdrawal(v_w, 'Saque cancelado, valor devolvido');
  return v_w;
end;
$$;

-- Admin: lista os saques (com nome do usu├írio) para decidir
create or replace function public.admin_list_withdrawals(p_status text default null)
returns table (
  id uuid,
  user_id uuid,
  user_name text,
  username text,
  amount_cents bigint,
  status text,
  pix_key_type text,
  pix_key text,
  holder_name text,
  holder_document text,
  reject_reason text,
  created_at timestamptz,
  reviewed_at timestamptz
)
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if not public.is_app_admin() then
    raise exception 'NOT_ADMIN';
  end if;

  return query
  select w.id, w.user_id,
         coalesce(nullif(trim(p.display_name), ''), p.username),
         p.username,
         w.amount_cents, w.status, w.pix_key_type, w.pix_key, w.holder_name, w.holder_document,
         w.reject_reason, w.created_at, w.reviewed_at
    from public.wallet_withdrawals w
    join public.profiles p on p.id = w.user_id
   where p_status is null or w.status = p_status
   order by (w.status = 'pending') desc, w.created_at desc
   limit 300;
end;
$$;

-- Admin: libera ou recusa (recusar devolve o valor ao saldo do usu├írio)
create or replace function public.admin_review_withdrawal(
  p_id uuid,
  p_approve boolean,
  p_reason text default null
)
returns public.wallet_withdrawals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_w public.wallet_withdrawals;
begin
  if not public.is_app_admin() then
    raise exception 'NOT_ADMIN';
  end if;

  select * into v_w from public.wallet_withdrawals where id = p_id for update;
  if not found then
    raise exception 'WITHDRAWAL_NOT_FOUND';
  end if;
  if v_w.status <> 'pending' then
    raise exception 'NOT_PENDING';
  end if;

  if p_approve then
    update public.wallet_withdrawals
       set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
     where id = v_w.id returning * into v_w;
  else
    update public.wallet_withdrawals
       set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(),
           reject_reason = coalesce(nullif(trim(p_reason), ''), 'Saque n├úo aprovado')
     where id = v_w.id returning * into v_w;

    perform public._wallet_refund_withdrawal(v_w, 'Saque recusado, valor devolvido');
  end if;

  return v_w;
end;
$$;

grant execute on function public.wallet_request_withdrawal(bigint) to authenticated;
grant execute on function public.wallet_cancel_withdrawal(uuid) to authenticated;
grant execute on function public.admin_list_withdrawals(text) to authenticated;
grant execute on function public.admin_review_withdrawal(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5) Realtime
-- ---------------------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table public.wallet_deposits;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.wallet_withdrawals;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.wallet_transactions;
exception when duplicate_object then null;
end $$;
