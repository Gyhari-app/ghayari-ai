-- GHAYARI supplier onboarding and commission ledger foundation.
-- Additive migration: preserves all existing marketplace data and tables.

create table if not exists public.supplier_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  business_name text not null,
  contact_name text not null,
  email text not null,
  phone text not null,
  emirate text not null,
  trade_license_number text,
  business_type text not null default 'spare_parts_shop',
  brands text[] not null default '{}',
  notes text,
  status text not null default 'pending'
    check (status in ('pending','under_review','approved','rejected')),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint supplier_applications_business_name_check
    check (length(trim(business_name)) between 2 and 160),
  constraint supplier_applications_phone_check
    check (length(trim(phone)) between 7 and 32)
);

create index if not exists supplier_applications_user_created_idx
  on public.supplier_applications(user_id, created_at desc);
create index if not exists supplier_applications_status_created_idx
  on public.supplier_applications(status, created_at desc);
create unique index if not exists supplier_applications_one_per_user_idx
  on public.supplier_applications(user_id);

alter table public.supplier_applications enable row level security;
revoke all on public.supplier_applications from anon, authenticated;
grant select, insert, update on public.supplier_applications to authenticated;

drop policy if exists supplier_applications_read_own_or_admin on public.supplier_applications;
create policy supplier_applications_read_own_or_admin
  on public.supplier_applications for select to authenticated
  using (
    user_id = (select auth.uid())
    or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

drop policy if exists supplier_applications_insert_own on public.supplier_applications;
create policy supplier_applications_insert_own
  on public.supplier_applications for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and status = 'pending'
  );

drop policy if exists supplier_applications_admin_update on public.supplier_applications;
create policy supplier_applications_admin_update
  on public.supplier_applications for update to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create table if not exists public.marketplace_commissions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  order_item_id uuid references public.order_items(id) on delete restrict,
  supplier_user_id uuid references auth.users(id) on delete set null,
  gross_amount numeric(12,2) not null check (gross_amount >= 0),
  commission_rate numeric(5,4) not null check (commission_rate >= 0 and commission_rate <= 1),
  commission_amount numeric(12,2) not null check (commission_amount >= 0),
  currency_code text not null default 'AED' check (currency_code = 'AED'),
  status text not null default 'pending'
    check (status in ('pending','earned','paid','reversed')),
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists marketplace_commissions_order_idx
  on public.marketplace_commissions(order_id);
create index if not exists marketplace_commissions_status_created_idx
  on public.marketplace_commissions(status, created_at desc);

alter table public.marketplace_commissions enable row level security;
revoke all on public.marketplace_commissions from anon, authenticated;

-- Part requests must only be created and read by their authenticated owner.
revoke all on public.marketplace_part_requests from anon, authenticated;
grant insert, select on public.marketplace_part_requests to authenticated;
