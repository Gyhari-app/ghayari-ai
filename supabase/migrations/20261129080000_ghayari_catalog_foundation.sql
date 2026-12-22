-- GHAYARI catalog + part-request foundation.
-- Additive and idempotent: creates only missing objects, never drops or alters existing data.
-- Sorts before 20261129090000 so the supplier migration's grants on marketplace_part_requests succeed.
-- Contains NO seed/sample rows: catalog content must come from verified suppliers or licensed feeds.

create table if not exists public.catalog_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  source_type text not null default 'supplier_feed'
    check (source_type in ('supplier_feed','licensed_catalog','manual','public_page')),
  terms_url text,
  last_synced_at timestamptz,
  sync_status text not null default 'never' check (sync_status in ('never','ok','partial','failed')),
  last_error text,
  created_at timestamptz not null default now()
);

create table if not exists public.catalog_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_ar text not null,
  name_en text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.catalog_products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.catalog_categories(id) on delete set null,
  source_id uuid references public.catalog_sources(id) on delete set null,
  title text not null check (length(trim(title)) between 2 and 240),
  title_ar text,
  brand text,
  manufacturer text,
  normalized_mpn text,
  image_url text check (image_url is null or image_url ~* '^https://'),
  description text,
  is_published boolean not null default false,
  retrieved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists catalog_products_category_idx on public.catalog_products(category_id);
create index if not exists catalog_products_source_idx on public.catalog_products(source_id);
create index if not exists catalog_products_published_updated_idx
  on public.catalog_products(is_published, updated_at desc);
create index if not exists catalog_products_mpn_idx on public.catalog_products(normalized_mpn);

-- OEM/MPN aliases stay separate from the canonical product.
create table if not exists public.catalog_product_numbers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.catalog_products(id) on delete cascade,
  number_type text not null check (number_type in ('oem','mpn','aftermarket','supersession')),
  number text not null,
  brand text,
  unique (product_id, number_type, number)
);
create index if not exists catalog_product_numbers_number_idx on public.catalog_product_numbers(number);

-- Fitment is only ever shown when verified; keep that flag explicit.
create table if not exists public.catalog_vehicle_fitments (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.catalog_products(id) on delete cascade,
  make text not null,
  model text not null,
  year_from integer check (year_from between 1950 and 2100),
  year_to integer check (year_to between 1950 and 2100),
  engine text,
  verified boolean not null default false,
  verification_source text,
  created_at timestamptz not null default now(),
  check (year_to is null or year_from is null or year_to >= year_from)
);
create index if not exists catalog_vehicle_fitments_product_idx on public.catalog_vehicle_fitments(product_id);
create index if not exists catalog_vehicle_fitments_vehicle_idx on public.catalog_vehicle_fitments(make, model);

-- Supplier offers are separate from canonical products.
create table if not exists public.catalog_supplier_offers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.catalog_products(id) on delete cascade,
  supplier_user_id uuid references auth.users(id) on delete set null,
  price numeric(12,2) check (price is null or price >= 0),
  currency_code text not null default 'AED' check (currency_code = 'AED'),
  availability_status text not null default 'unknown'
    check (availability_status in ('in_stock','low_stock','out_of_stock','on_request','unknown')),
  quantity_available integer check (quantity_available is null or quantity_available >= 0),
  lead_time_hours integer check (lead_time_hours is null or lead_time_hours >= 0),
  is_active boolean not null default true,
  retrieved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists catalog_supplier_offers_product_idx on public.catalog_supplier_offers(product_id);
create index if not exists catalog_supplier_offers_supplier_idx on public.catalog_supplier_offers(supplier_user_id);
create index if not exists catalog_supplier_offers_active_idx on public.catalog_supplier_offers(is_active, product_id);

create table if not exists public.marketplace_part_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  vehicle_make text not null check (length(trim(vehicle_make)) between 1 and 80),
  vehicle_model text not null check (length(trim(vehicle_model)) between 1 and 80),
  vehicle_year integer check (vehicle_year is null or vehicle_year between 1950 and 2100),
  part_name text not null check (length(trim(part_name)) between 2 and 200),
  contact_phone text not null check (length(trim(contact_phone)) between 7 and 32),
  notes text check (notes is null or length(notes) <= 2000),
  service_area text not null default 'abu_dhabi',
  fulfillment_type text not null default 'delivery' check (fulfillment_type in ('delivery','pickup')),
  status text not null default 'open' check (status in ('open','in_progress','fulfilled','closed')),
  created_at timestamptz not null default now()
);
create index if not exists marketplace_part_requests_customer_idx
  on public.marketplace_part_requests(customer_id, created_at desc);
create index if not exists marketplace_part_requests_status_idx
  on public.marketplace_part_requests(status, created_at desc);

-- ---------- Row level security ----------
alter table public.catalog_sources enable row level security;
alter table public.catalog_categories enable row level security;
alter table public.catalog_products enable row level security;
alter table public.catalog_product_numbers enable row level security;
alter table public.catalog_vehicle_fitments enable row level security;
alter table public.catalog_supplier_offers enable row level security;
alter table public.marketplace_part_requests enable row level security;

revoke all on public.catalog_sources, public.catalog_categories, public.catalog_products,
  public.catalog_product_numbers, public.catalog_vehicle_fitments,
  public.catalog_supplier_offers, public.marketplace_part_requests from anon, authenticated;

-- Public read of published catalog data only.
grant select on public.catalog_categories, public.catalog_products,
  public.catalog_product_numbers, public.catalog_supplier_offers to anon, authenticated;
grant select on public.catalog_vehicle_fitments to anon, authenticated;

drop policy if exists catalog_categories_public_read on public.catalog_categories;
create policy catalog_categories_public_read on public.catalog_categories
  for select to anon, authenticated using (is_active);

drop policy if exists catalog_products_public_read on public.catalog_products;
create policy catalog_products_public_read on public.catalog_products
  for select to anon, authenticated using (is_published);

drop policy if exists catalog_product_numbers_public_read on public.catalog_product_numbers;
create policy catalog_product_numbers_public_read on public.catalog_product_numbers
  for select to anon, authenticated
  using (exists (select 1 from public.catalog_products p where p.id = product_id and p.is_published));

drop policy if exists catalog_vehicle_fitments_public_read on public.catalog_vehicle_fitments;
create policy catalog_vehicle_fitments_public_read on public.catalog_vehicle_fitments
  for select to anon, authenticated
  using (verified and exists (select 1 from public.catalog_products p where p.id = product_id and p.is_published));

drop policy if exists catalog_supplier_offers_public_read on public.catalog_supplier_offers;
create policy catalog_supplier_offers_public_read on public.catalog_supplier_offers
  for select to anon, authenticated
  using (is_active and exists (select 1 from public.catalog_products p where p.id = product_id and p.is_published));

-- Catalog writes: admins only (supplier-facing writes will be added with the seller dashboard).
grant select, insert, update, delete on public.catalog_sources, public.catalog_categories,
  public.catalog_products, public.catalog_product_numbers, public.catalog_vehicle_fitments,
  public.catalog_supplier_offers to authenticated;

do $$
declare t text;
begin
  foreach t in array array['catalog_sources','catalog_categories','catalog_products',
    'catalog_product_numbers','catalog_vehicle_fitments','catalog_supplier_offers'] loop
    execute format('drop policy if exists %I on public.%I', t || '_admin_all', t);
    execute format($p$create policy %I on public.%I for all to authenticated
      using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
      with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')$p$, t || '_admin_all', t);
  end loop;
end $$;

-- Admins also see unpublished/inactive rows through the policy above (policies are OR-ed).

-- Part requests: authenticated owner only; admins can read/update for fulfilment.
grant select, insert on public.marketplace_part_requests to authenticated;

drop policy if exists marketplace_part_requests_owner_read on public.marketplace_part_requests;
create policy marketplace_part_requests_owner_read on public.marketplace_part_requests
  for select to authenticated
  using (customer_id = (select auth.uid()) or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists marketplace_part_requests_owner_insert on public.marketplace_part_requests;
create policy marketplace_part_requests_owner_insert on public.marketplace_part_requests
  for insert to authenticated
  with check (
    customer_id = (select auth.uid())
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and status = 'open'
  );

drop policy if exists marketplace_part_requests_admin_update on public.marketplace_part_requests;
create policy marketplace_part_requests_admin_update on public.marketplace_part_requests
  for update to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Keep updated_at honest.
create or replace function public.ghayari_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
revoke execute on function public.ghayari_touch_updated_at() from public, anon, authenticated;

drop trigger if exists catalog_products_touch on public.catalog_products;
create trigger catalog_products_touch before update on public.catalog_products
  for each row execute function public.ghayari_touch_updated_at();
drop trigger if exists catalog_supplier_offers_touch on public.catalog_supplier_offers;
create trigger catalog_supplier_offers_touch before update on public.catalog_supplier_offers
  for each row execute function public.ghayari_touch_updated_at();
