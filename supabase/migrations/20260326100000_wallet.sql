-- Carteira (saldo em reais) + extrato.
-- O app só LÊ o saldo. Débitos passam por funções seguras (security definer) e
-- créditos (depósito PIX/cartão) só podem ser feitos pelo servidor (service_role / SQL editor).

create table if not exists public.wallets (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  balance_cents bigint not null default 0 check (balance_cents >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- amount_cents é assinado: positivo = entrou, negativo = saiu
  type text not null check (type in ('deposit', 'spend', 'refund', 'earned', 'withdrawal')),
  amount_cents bigint not null check (amount_cents <> 0),
  balance_after_cents bigint not null,
  description text not null default '',
  ref_type text,
  ref_id text,
  created_at timestamptz not null default now()
);

create index if not exists wallet_transactions_user_idx
  on public.wallet_transactions (user_id, created_at desc);

alter table public.wallets enable row level security;
alter table public.wallet_transactions enable row level security;

-- Cada usuário só enxerga a própria carteira. Sem policies de insert/update/delete:
-- o cliente nunca consegue alterar saldo diretamente.
drop policy if exists wallets_select_own on public.wallets;
create policy wallets_select_own
  on public.wallets for select to authenticated
  using (user_id = auth.uid());

drop policy if exists wallet_tx_select_own on public.wallet_transactions;
create policy wallet_tx_select_own
  on public.wallet_transactions for select to authenticated
  using (user_id = auth.uid());

-- Saldo atual (0 se ainda não existir carteira)
create or replace function public.wallet_balance()
returns bigint
language sql
security definer
set search_path = public
stable
as $$
  select coalesce((select balance_cents from public.wallets where user_id = auth.uid()), 0);
$$;

-- Débito interno (não exposto ao cliente)
create or replace function public._wallet_debit(
  p_user uuid,
  p_amount_cents bigint,
  p_description text,
  p_ref_type text,
  p_ref_id text
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance bigint;
begin
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  insert into public.wallets (user_id) values (p_user) on conflict (user_id) do nothing;

  select balance_cents into v_balance
  from public.wallets where user_id = p_user for update;

  if v_balance < p_amount_cents then
    raise exception 'INSUFFICIENT_FUNDS';
  end if;

  v_balance := v_balance - p_amount_cents;

  update public.wallets
  set balance_cents = v_balance, updated_at = now()
  where user_id = p_user;

  insert into public.wallet_transactions
    (user_id, type, amount_cents, balance_after_cents, description, ref_type, ref_id)
  values
    (p_user, 'spend', -p_amount_cents, v_balance, coalesce(p_description, ''), p_ref_type, p_ref_id);

  return v_balance;
end;
$$;

revoke all on function public._wallet_debit(uuid, bigint, text, text, text) from public, anon, authenticated;

-- Gasto avulso (presente de efeito na live/batalha). Devolve o novo saldo.
create or replace function public.wallet_spend(
  p_amount_cents bigint,
  p_description text default '',
  p_ref_type text default null,
  p_ref_id text default null
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  return public._wallet_debit(auth.uid(), p_amount_cents, p_description, p_ref_type, p_ref_id);
end;
$$;

-- Paga um pedido de presente real com o saldo (pending_payment -> paid)
create or replace function public.wallet_pay_real_gift(p_order_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.real_gift_orders%rowtype;
  v_balance bigint;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_order
  from public.real_gift_orders
  where id = p_order_id and sender_id = auth.uid() and status = 'pending_payment'
  for update;

  if not found then
    raise exception 'ORDER_NOT_PAYABLE';
  end if;

  v_balance := public._wallet_debit(
    auth.uid(),
    v_order.price_cents::bigint,
    'Presente real: ' || v_order.item_name,
    'real_gift_order',
    v_order.id::text
  );

  update public.real_gift_orders set status = 'paid' where id = v_order.id;

  return v_balance;
end;
$$;

-- Crédito (depósito). SÓ servidor: webhook de pagamento (service_role) ou SQL editor.
create or replace function public.wallet_credit(
  p_user uuid,
  p_amount_cents bigint,
  p_description text default 'Depósito',
  p_ref_type text default 'deposit',
  p_ref_id text default null
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance bigint;
begin
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  insert into public.wallets (user_id) values (p_user) on conflict (user_id) do nothing;

  update public.wallets
  set balance_cents = balance_cents + p_amount_cents, updated_at = now()
  where user_id = p_user
  returning balance_cents into v_balance;

  insert into public.wallet_transactions
    (user_id, type, amount_cents, balance_after_cents, description, ref_type, ref_id)
  values
    (p_user, 'deposit', p_amount_cents, v_balance, p_description, p_ref_type, p_ref_id);

  return v_balance;
end;
$$;

revoke all on function public.wallet_credit(uuid, bigint, text, text, text) from public, anon, authenticated;
grant execute on function public.wallet_credit(uuid, bigint, text, text, text) to service_role;

grant execute on function public.wallet_balance() to authenticated;
grant execute on function public.wallet_spend(bigint, text, text, text) to authenticated;
grant execute on function public.wallet_pay_real_gift(uuid) to authenticated;

-- Para testar: no SQL editor do Supabase, adicione R$ 50,00 (5000 centavos) a um usuário:
--   select public.wallet_credit('<UUID_DO_USUARIO>', 5000, 'Depósito de teste');

do $$
begin
  alter publication supabase_realtime add table public.wallets;
exception when duplicate_object then null;
end $$;
