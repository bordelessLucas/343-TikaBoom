-- Base de lojistas, catálogo próprio, estoque e expedição de presentes reais.
-- Dados fiscais/contato da loja ficam separados dos dados impressos na etiqueta.

create table if not exists public.merchant_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  store_name text not null,
  legal_name text not null,
  cnpj text not null,
  phone text not null,
  email text not null,
  cep text not null,
  street text not null,
  number text not null,
  complement text,
  neighborhood text not null,
  city text not null,
  state text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.merchant_profiles enable row level security;
drop policy if exists merchant_profiles_select_own on public.merchant_profiles;
create policy merchant_profiles_select_own on public.merchant_profiles
  for select to authenticated using (user_id = auth.uid() or public.is_app_admin());
drop policy if exists merchant_profiles_insert_own on public.merchant_profiles;
create policy merchant_profiles_insert_own on public.merchant_profiles
  for insert to authenticated with check (user_id = auth.uid() and status = 'pending');
drop policy if exists merchant_profiles_update_own on public.merchant_profiles;
create policy merchant_profiles_update_own on public.merchant_profiles
  for update to authenticated using (user_id = auth.uid() or public.is_app_admin())
  with check (user_id = auth.uid() or public.is_app_admin());

create table if not exists public.merchant_products (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchant_profiles (user_id) on delete cascade,
  sku text not null,
  name text not null,
  description text,
  image_url text,
  category text not null,
  price_cents integer not null check (price_cents > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (merchant_id, sku)
);

create table if not exists public.merchant_product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.merchant_products (id) on delete cascade,
  variant_name text not null default 'Padrão',
  sku text not null unique,
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  reserved_quantity integer not null default 0 check (reserved_quantity >= 0 and reserved_quantity <= stock_quantity),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.merchant_inventory_movements (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchant_profiles (user_id) on delete cascade,
  variant_id uuid not null references public.merchant_product_variants (id) on delete restrict,
  order_id uuid references public.real_gift_orders (id) on delete set null,
  movement_type text not null check (movement_type in ('opening_balance', 'restock', 'sale', 'reservation', 'release', 'adjustment', 'return')),
  quantity_delta integer not null check (quantity_delta <> 0),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.real_gift_shipments (
  order_id uuid primary key references public.real_gift_orders (id) on delete cascade,
  merchant_id uuid not null references public.merchant_profiles (user_id) on delete restrict,
  recipient_name text not null,
  recipient_cep text not null,
  recipient_street text not null,
  recipient_number text not null,
  recipient_complement text,
  recipient_neighborhood text not null,
  recipient_city text not null,
  recipient_state text not null,
  carrier text,
  tracking_code text,
  barcode_value text,
  label_qr_value text,
  status text not null default 'ready' check (status in ('ready', 'label_created', 'shipped', 'delivered', 'exception', 'cancelled')),
  shipped_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.real_gift_orders add column if not exists merchant_id uuid references public.merchant_profiles (user_id) on delete set null;
alter table public.real_gift_orders add column if not exists merchant_product_id uuid references public.merchant_products (id) on delete set null;
alter table public.real_gift_orders add column if not exists merchant_variant_id uuid references public.merchant_product_variants (id) on delete set null;

create index if not exists merchant_products_owner_idx on public.merchant_products (merchant_id, active);
create index if not exists merchant_inventory_movements_owner_idx on public.merchant_inventory_movements (merchant_id, created_at desc);
create index if not exists real_gift_shipments_merchant_idx on public.real_gift_shipments (merchant_id, status, created_at desc);

alter table public.merchant_products enable row level security;
alter table public.merchant_product_variants enable row level security;
alter table public.merchant_inventory_movements enable row level security;
alter table public.real_gift_shipments enable row level security;

drop policy if exists merchant_products_select on public.merchant_products;
create policy merchant_products_select on public.merchant_products for select to authenticated
  using (merchant_id = auth.uid() or (active and exists (
    select 1 from public.merchant_profiles mp where mp.user_id = merchant_id and mp.status = 'approved'
  )) or public.is_app_admin());
drop policy if exists merchant_products_insert_own on public.merchant_products;
create policy merchant_products_insert_own on public.merchant_products for insert to authenticated
  with check (merchant_id = auth.uid() and exists (
    select 1 from public.merchant_profiles mp where mp.user_id = merchant_id
      and (mp.status = 'approved' or (mp.status = 'pending' and active = false))
  ));
drop policy if exists merchant_products_update_own on public.merchant_products;
create policy merchant_products_update_own on public.merchant_products for update to authenticated
  using (merchant_id = auth.uid() or public.is_app_admin())
  with check (merchant_id = auth.uid() or public.is_app_admin());
drop policy if exists merchant_products_delete_own on public.merchant_products;
create policy merchant_products_delete_own on public.merchant_products for delete to authenticated
  using (merchant_id = auth.uid() or public.is_app_admin());

drop policy if exists merchant_variants_select on public.merchant_product_variants;
create policy merchant_variants_select on public.merchant_product_variants for select to authenticated
  using (exists (select 1 from public.merchant_products p where p.id = product_id and (p.merchant_id = auth.uid() or (p.active and exists (select 1 from public.merchant_profiles mp where mp.user_id = p.merchant_id and mp.status = 'approved')))) or public.is_app_admin());
drop policy if exists merchant_variants_write_own on public.merchant_product_variants;
create policy merchant_variants_write_own on public.merchant_product_variants for all to authenticated
  using (exists (select 1 from public.merchant_products p where p.id = product_id and p.merchant_id = auth.uid()) or public.is_app_admin())
  with check (exists (select 1 from public.merchant_products p where p.id = product_id and p.merchant_id = auth.uid()) or public.is_app_admin());

drop policy if exists merchant_inventory_select_own on public.merchant_inventory_movements;
create policy merchant_inventory_select_own on public.merchant_inventory_movements for select to authenticated
  using (merchant_id = auth.uid() or public.is_app_admin());
drop policy if exists merchant_inventory_insert_own on public.merchant_inventory_movements;
create policy merchant_inventory_insert_own on public.merchant_inventory_movements for insert to authenticated
  with check (merchant_id = auth.uid() or public.is_app_admin());

-- A etiqueta/expedição só é visível ao lojista responsável, destinatário, operador/admin.
-- Comprador/remetente não recebe acesso aos dados privados do lojista nem ao endereço do destinatário.
drop policy if exists real_gift_shipments_select_parties on public.real_gift_shipments;
create policy real_gift_shipments_select_parties on public.real_gift_shipments for select to authenticated
  using (merchant_id = auth.uid() or public.is_app_admin() or exists (
    select 1 from public.real_gift_orders o where o.id = order_id and o.recipient_id = auth.uid()
  ));
drop policy if exists real_gift_shipments_insert_merchant on public.real_gift_shipments;
create policy real_gift_shipments_insert_merchant on public.real_gift_shipments for insert to authenticated
  with check (merchant_id = auth.uid() and exists (
    select 1 from public.real_gift_orders o where o.id = order_id and o.status in ('paid', 'processing')
  ));
drop policy if exists real_gift_shipments_update_merchant on public.real_gift_shipments;
create policy real_gift_shipments_update_merchant on public.real_gift_shipments for update to authenticated
  using (merchant_id = auth.uid() or public.is_app_admin())
  with check (merchant_id = auth.uid() or public.is_app_admin());

-- Projeção para imprimir; campos fiscais/de contato/endereço do lojista nunca fazem parte do resultado.
create or replace function public.get_real_gift_shipping_label(p_order_id uuid)
returns table (
  customer_name text,
  customer_street text,
  customer_number text,
  customer_complement text,
  customer_neighborhood text,
  customer_city text,
  customer_state text,
  customer_cep text,
  tracking_code text,
  barcode_value text,
  qr_value text,
  sender_line text
)
language sql
stable
security definer
set search_path = public
as $$
  select s.recipient_name, s.recipient_street, s.recipient_number,
    s.recipient_complement, s.recipient_neighborhood, s.recipient_city,
    s.recipient_state, s.recipient_cep, s.tracking_code, s.barcode_value,
    s.label_qr_value, 'Enviado por: ' || mp.store_name || ' via TikaBoom'
  from public.real_gift_shipments s
  join public.merchant_profiles mp on mp.user_id = s.merchant_id
  where s.order_id = p_order_id
    and (s.merchant_id = auth.uid() or public.is_app_admin()
      or exists (select 1 from public.real_gift_orders o where o.id = p_order_id and o.recipient_id = auth.uid()));
$$;
revoke all on function public.get_real_gift_shipping_label(uuid) from public;
grant execute on function public.get_real_gift_shipping_label(uuid) to authenticated;

-- Vitrine pública entrega somente campos de venda, sem dados fiscais ou endereço da loja.
create or replace function public.list_storefront_products()
returns table (
  id uuid,
  merchant_id uuid,
  store_name text,
  name text,
  description text,
  category text,
  price_cents integer,
  image_url text,
  available_quantity integer,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.merchant_id, mp.store_name, p.name, p.description, p.category,
    p.price_cents, p.image_url,
    coalesce(sum(v.stock_quantity - v.reserved_quantity), 0)::integer,
    p.created_at
  from public.merchant_products p
  join public.merchant_profiles mp on mp.user_id = p.merchant_id
  left join public.merchant_product_variants v on v.product_id = p.id and v.active
  where p.active and mp.status = 'approved'
  group by p.id, mp.store_name
  having coalesce(sum(v.stock_quantity - v.reserved_quantity), 0) > 0
  order by p.created_at desc;
$$;
revoke all on function public.list_storefront_products() from public;
grant execute on function public.list_storefront_products() to authenticated;
