-- Compatibilidade para merchant_products criada antes da coluna de imagem.
alter table public.merchant_products
  add column if not exists image_url text;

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
