-- Lojistas podem preparar catálogo antes da aprovação; rascunhos não aparecem na vitrine.
drop policy if exists merchant_products_insert_own on public.merchant_products;
create policy merchant_products_insert_own on public.merchant_products for insert to authenticated
  with check (merchant_id = auth.uid() and exists (
    select 1 from public.merchant_profiles mp where mp.user_id = merchant_id
      and (mp.status = 'approved' or (mp.status = 'pending' and active = false))
  ));

-- Quando a loja for aprovada, publica os produtos preparados como rascunho.
create or replace function public.publish_merchant_drafts_on_approval()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    update public.merchant_products
       set active = true
     where merchant_id = new.user_id and active = false;
  end if;
  return new;
end;
$$;

drop trigger if exists merchant_publish_drafts_on_approval on public.merchant_profiles;
create trigger merchant_publish_drafts_on_approval
after update of status on public.merchant_profiles
for each row execute function public.publish_merchant_drafts_on_approval();
