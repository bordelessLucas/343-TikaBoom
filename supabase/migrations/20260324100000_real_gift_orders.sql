-- Presente Real: pedidos de presentes físicos (live OU amigo, sem live)
-- Pagamento/lojista entram numa fase seguinte; por ora o pedido fica em pending_payment.

create table if not exists public.real_gift_orders (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  live_id uuid references public.lives (id) on delete set null,
  item_id text not null,
  item_name text not null,
  category text not null,
  price_cents integer not null check (price_cents >= 0),
  size text,
  message text,
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'paid', 'processing', 'shipped', 'delivered', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint real_gift_orders_no_self check (sender_id <> recipient_id)
);

create index if not exists real_gift_orders_sender_idx
  on public.real_gift_orders (sender_id, created_at desc);
create index if not exists real_gift_orders_recipient_idx
  on public.real_gift_orders (recipient_id, created_at desc);

alter table public.real_gift_orders enable row level security;

-- Remetente e destinatário veem o pedido (endereço/medidas NÃO ficam aqui)
drop policy if exists real_gift_orders_select on public.real_gift_orders;
create policy real_gift_orders_select
  on public.real_gift_orders for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid());

-- Só cria pedido para quem ativou "receber presentes reais"
drop policy if exists real_gift_orders_insert on public.real_gift_orders;
create policy real_gift_orders_insert
  on public.real_gift_orders for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.streamer_accepts_real_gifts(recipient_id)
  );

-- Remetente pode cancelar enquanto não pago
drop policy if exists real_gift_orders_cancel on public.real_gift_orders;
create policy real_gift_orders_cancel
  on public.real_gift_orders for update to authenticated
  using (sender_id = auth.uid() and status = 'pending_payment')
  with check (sender_id = auth.uid() and status in ('pending_payment', 'cancelled'));

create or replace function public.touch_real_gift_orders_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists real_gift_orders_updated_at on public.real_gift_orders;
create trigger real_gift_orders_updated_at
  before update on public.real_gift_orders
  for each row execute function public.touch_real_gift_orders_updated_at();
