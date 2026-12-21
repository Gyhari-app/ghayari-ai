-- GHAYARI request-first marketplace: customer cars, request photos, supplier
-- replies, a supplier-safe view of open requests, and two RPCs.
--
-- Additive and idempotent (safe to run twice). It never drops, truncates,
-- renames or recreates an existing table. The only existing object it replaces
-- is the single-column status check on public.marketplace_part_requests, which
-- is widened (all live values stay valid).
--
-- Security model:
--   * supplier = auth user with an 'approved' row in public.supplier_applications
--     (and a non-anonymous JWT); admin = app_metadata.role = 'admin'.
--   * Suppliers never get a table or column path to contact_phone. They read
--     open requests only through public.supplier_open_requests (no phone), and
--     the phone is released only by public.request_contact() to the supplier
--     whose reply the customer chose.
--   * Anonymous (is_anonymous) users cannot create requests, cars, photos or
--     replies. The anon role gets no privileges on anything created here.

-- Fail fast instead of queueing behind live traffic (and blocking it) while
-- waiting for a lock on marketplace_part_requests or storage.objects. Session
-- level so it works with or without a wrapping transaction; reset at the end.
set lock_timeout = '5s';

-- >>> BASELINE START: public.marketplace_part_requests as it exists live --------
-- This table was created on the live project outside the repo migrations.
-- Every statement below is a no-op when the table already exists (live), and
-- recreates the live shape on a fresh database (local tests, dev branches).
create table if not exists public.marketplace_part_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  part_name text not null,
  vehicle_make text not null,
  vehicle_model text not null,
  vehicle_year integer,
  contact_phone text not null,
  service_area text not null default 'abu_dhabi',
  fulfillment_type text not null default 'delivery',
  notes text,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  constraint marketplace_part_requests_contact_phone_check
    check (length(trim(contact_phone)) between 7 and 32),
  constraint marketplace_part_requests_fulfillment_type_check
    check (fulfillment_type in ('delivery','pickup')),
  constraint marketplace_part_requests_notes_check
    check (notes is null or length(notes) <= 2000),
  constraint marketplace_part_requests_part_name_check
    check (length(trim(part_name)) between 2 and 200),
  constraint marketplace_part_requests_status_check
    check (status in ('open','in_progress','fulfilled','closed')),
  constraint marketplace_part_requests_vehicle_make_check
    check (length(trim(vehicle_make)) between 1 and 80),
  constraint marketplace_part_requests_vehicle_model_check
    check (length(trim(vehicle_model)) between 1 and 80),
  constraint marketplace_part_requests_vehicle_year_check
    check (vehicle_year is null or vehicle_year between 1950 and 2100)
);

create index if not exists marketplace_part_requests_customer_idx
  on public.marketplace_part_requests (customer_id, created_at desc);
create index if not exists marketplace_part_requests_status_idx
  on public.marketplace_part_requests (status, created_at desc);

alter table public.marketplace_part_requests enable row level security;

-- The live table already has its three policies (owner read, owner insert,
-- admin update). Create equivalents only when the table has no policies at
-- all, so live is never given duplicate or renamed policies.
do $baseline$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'marketplace_part_requests'
  ) then
    create policy marketplace_part_requests_owner_read
      on public.marketplace_part_requests for select to authenticated
      using (
        customer_id = (select auth.uid())
        or ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
      );

    create policy marketplace_part_requests_owner_insert
      on public.marketplace_part_requests for insert to authenticated
      with check (
        customer_id = (select auth.uid())
        and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
        and status = 'open'
      );

    create policy marketplace_part_requests_admin_update
      on public.marketplace_part_requests for update to authenticated
      using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
      with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');
  end if;
end
$baseline$;

-- Live grants: authenticated has INSERT and SELECT only; anon has nothing.
revoke all on public.marketplace_part_requests from anon, authenticated;
grant insert, select on public.marketplace_part_requests to authenticated;
-- <<< BASELINE END -------------------------------------------------------------

-- 1. Widen the request status check (the only existing object replaced) ------
-- Drops every single-column CHECK on marketplace_part_requests.status, whatever
-- its live name, then adds the widened one. Legacy values stay valid.
do $status$
declare
  _status_attnum smallint;
  _con record;
begin
  select attnum into _status_attnum
  from pg_attribute
  where attrelid = 'public.marketplace_part_requests'::regclass
    and attname = 'status'
    and not attisdropped;

  for _con in
    select conname
    from pg_constraint
    where conrelid = 'public.marketplace_part_requests'::regclass
      and contype = 'c'
      and conkey = array[_status_attnum]
  loop
    execute format(
      'alter table public.marketplace_part_requests drop constraint %I',
      _con.conname
    );
  end loop;

  alter table public.marketplace_part_requests
    add constraint marketplace_part_requests_status_check
    check (status in (
      'open','in_progress','fulfilled','closed',
      'offers_received','supplier_chosen','cancelled'
    ));
end
$status$;

-- 2. Supplier check ------------------------------------------------------------
create or replace function public.is_approved_supplier()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and exists (
      select 1
      from public.supplier_applications sa
      where sa.user_id = (select auth.uid())
        and sa.status = 'approved'
    )
$$;

revoke all on function public.is_approved_supplier() from public, anon;
grant execute on function public.is_approved_supplier() to authenticated;

-- Is a given user an approved supplier right now? Customers cannot read
-- supplier_applications, so their reply-read policy needs this definer helper.
-- It returns only a boolean for a uuid the caller already holds.
create or replace function public.is_supplier_approved(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.supplier_applications sa
    where sa.user_id = p_user_id
      and sa.status = 'approved'
  )
$$;

revoke all on function public.is_supplier_approved(uuid) from public, anon;
grant execute on function public.is_supplier_approved(uuid) to authenticated;

-- 3. Customer vehicles ---------------------------------------------------------
create table if not exists public.customer_vehicles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  make text not null,
  model text not null,
  year integer,
  vin text,
  created_at timestamptz not null default now(),
  constraint customer_vehicles_make_check check (length(trim(make)) between 1 and 80),
  constraint customer_vehicles_model_check check (length(trim(model)) between 1 and 80),
  constraint customer_vehicles_year_check check (year is null or year between 1950 and 2100),
  constraint customer_vehicles_vin_check check (vin is null or length(trim(vin)) between 11 and 17)
);

create index if not exists customer_vehicles_owner_idx
  on public.customer_vehicles (owner_id, created_at desc);

alter table public.customer_vehicles enable row level security;
revoke all on public.customer_vehicles from anon, authenticated;
grant select, insert, update, delete on public.customer_vehicles to authenticated;

drop policy if exists customer_vehicles_read_own_or_admin on public.customer_vehicles;
create policy customer_vehicles_read_own_or_admin
  on public.customer_vehicles for select to authenticated
  using (
    owner_id = (select auth.uid())
    or ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

drop policy if exists customer_vehicles_insert_own on public.customer_vehicles;
create policy customer_vehicles_insert_own
  on public.customer_vehicles for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists customer_vehicles_update_own on public.customer_vehicles;
create policy customer_vehicles_update_own
  on public.customer_vehicles for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists customer_vehicles_delete_own on public.customer_vehicles;
create policy customer_vehicles_delete_own
  on public.customer_vehicles for delete to authenticated
  using (owner_id = (select auth.uid()));

-- 4. Requests gain an optional saved car ---------------------------------------
alter table public.marketplace_part_requests
  add column if not exists vehicle_id uuid
  references public.customer_vehicles(id) on delete set null;

create index if not exists marketplace_part_requests_vehicle_idx
  on public.marketplace_part_requests (vehicle_id);

-- A request may only point at a car owned by the same customer.
create or replace function public.marketplace_part_requests_check_vehicle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.vehicle_id is not null and not exists (
    select 1 from public.customer_vehicles v
    where v.id = new.vehicle_id and v.owner_id = new.customer_id
  ) then
    raise exception 'vehicle does not belong to this customer'
      using errcode = '42501';
  end if;
  return new;
end
$$;

revoke all on function public.marketplace_part_requests_check_vehicle() from public, anon, authenticated;

drop trigger if exists marketplace_part_requests_check_vehicle on public.marketplace_part_requests;
create trigger marketplace_part_requests_check_vehicle
  before insert or update of vehicle_id, customer_id on public.marketplace_part_requests
  for each row execute function public.marketplace_part_requests_check_vehicle();

-- 5. Supplier-safe view of open requests (no contact_phone, no customer_id) ----
-- Runs with the owner's rights so approved suppliers can see open requests
-- without any policy on the base table; is_approved_supplier() gates rows.
create or replace view public.supplier_open_requests
with (security_invoker = false, security_barrier = true)
as
  select
    r.id,
    r.part_name,
    r.vehicle_make,
    r.vehicle_model,
    r.vehicle_year,
    r.service_area,
    r.fulfillment_type,
    r.notes,
    r.status,
    r.created_at
  from public.marketplace_part_requests r
  where r.status in ('open','offers_received')
    and (select public.is_approved_supplier());

revoke all on public.supplier_open_requests from public, anon, authenticated;
grant select on public.supplier_open_requests to authenticated;

-- 6. Request photos ------------------------------------------------------------
create table if not exists public.part_request_attachments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.marketplace_part_requests(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null,
  kind text not null default 'photo',
  created_at timestamptz not null default now(),
  constraint part_request_attachments_kind_check check (kind in ('photo')),
  constraint part_request_attachments_path_check
    check (storage_path = owner_id::text || '/' || request_id::text || '/' || split_part(storage_path, '/', 3)
           and length(split_part(storage_path, '/', 3)) between 1 and 200),
  constraint part_request_attachments_path_unique unique (storage_path)
);

create index if not exists part_request_attachments_request_idx
  on public.part_request_attachments (request_id);
create index if not exists part_request_attachments_owner_idx
  on public.part_request_attachments (owner_id);

alter table public.part_request_attachments enable row level security;
revoke all on public.part_request_attachments from anon, authenticated;
grant select, insert, delete on public.part_request_attachments to authenticated;

-- The read policy for attachments is created in section 10, after the
-- supplier_won_requests view it depends on.

drop policy if exists part_request_attachments_insert_own on public.part_request_attachments;
create policy part_request_attachments_insert_own
  on public.part_request_attachments for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and exists (
      select 1 from public.marketplace_part_requests r
      where r.id = part_request_attachments.request_id
        and r.customer_id = (select auth.uid())
    )
  );

drop policy if exists part_request_attachments_delete_own on public.part_request_attachments;
create policy part_request_attachments_delete_own
  on public.part_request_attachments for delete to authenticated
  using (owner_id = (select auth.uid()));

-- 7. Supplier replies ----------------------------------------------------------
create table if not exists public.part_request_replies (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.marketplace_part_requests(id) on delete cascade,
  supplier_user_id uuid not null references auth.users(id) on delete cascade,
  price numeric(12,2),
  currency_code text not null default 'AED',
  availability_status text not null default 'unknown',
  lead_time_hours integer,
  note text,
  status text not null default 'sent',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint part_request_replies_price_check check (price is null or price >= 0),
  constraint part_request_replies_currency_check check (currency_code = 'AED'),
  constraint part_request_replies_availability_check
    check (availability_status in ('in_stock','low_stock','out_of_stock','on_request','unknown')),
  constraint part_request_replies_lead_time_check
    check (lead_time_hours is null or lead_time_hours between 0 and 8760),
  constraint part_request_replies_note_check check (note is null or length(note) <= 1000),
  constraint part_request_replies_status_check
    check (status in ('sent','chosen','declined','withdrawn')),
  constraint part_request_replies_one_per_supplier unique (request_id, supplier_user_id)
);

create index if not exists part_request_replies_supplier_idx
  on public.part_request_replies (supplier_user_id, created_at desc);

alter table public.part_request_replies enable row level security;
revoke all on public.part_request_replies from anon, authenticated;
grant select, insert on public.part_request_replies to authenticated;
-- A sent reply is immutable: the customer must choose exactly what they saw.
-- The supplier may only withdraw it (status sent -> withdrawn). The
-- table-level revoke above also removes any column grants from older runs.
grant update (status) on public.part_request_replies to authenticated;

drop policy if exists part_request_replies_read on public.part_request_replies;
create policy part_request_replies_read
  on public.part_request_replies for select to authenticated
  using (
    supplier_user_id = (select auth.uid())
    or ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    -- The customer sees replies on own requests only while the supplier is
    -- still approved; a revoked supplier's replies are no longer offered.
    or (
      exists (
        select 1 from public.marketplace_part_requests r
        where r.id = part_request_replies.request_id
          and r.customer_id = (select auth.uid())
      )
      and public.is_supplier_approved(part_request_replies.supplier_user_id)
    )
  );

drop policy if exists part_request_replies_insert_supplier on public.part_request_replies;
create policy part_request_replies_insert_supplier
  on public.part_request_replies for insert to authenticated
  with check (
    supplier_user_id = (select auth.uid())
    and (select public.is_approved_supplier())
    and status = 'sent'
    and exists (
      select 1 from public.supplier_open_requests v
      where v.id = part_request_replies.request_id
    )
    -- no replying to one's own request
    and not exists (
      select 1 from public.marketplace_part_requests r
      where r.id = part_request_replies.request_id
        and r.customer_id = (select auth.uid())
    )
  );

drop policy if exists part_request_replies_update_own on public.part_request_replies;
create policy part_request_replies_update_own
  on public.part_request_replies for update to authenticated
  using (
    supplier_user_id = (select auth.uid())
    and status = 'sent'
    and (select public.is_approved_supplier())
  )
  with check (
    supplier_user_id = (select auth.uid())
    and status = 'withdrawn'
  );

-- Defence in depth (also binds the table owner and definer functions): only
-- the status may change, and only from 'sent' to withdrawn/chosen/declined.
create or replace function public.part_request_replies_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.request_id, new.supplier_user_id, new.price, new.currency_code,
      new.availability_status, new.lead_time_hours, new.note, new.created_at)
     is distinct from
     (old.id, old.request_id, old.supplier_user_id, old.price, old.currency_code,
      old.availability_status, old.lead_time_hours, old.note, old.created_at) then
    raise exception 'a sent reply is final and cannot be edited; it can only be withdrawn'
      using errcode = '42501';
  end if;
  if new.status is distinct from old.status
     and not (old.status = 'sent' and new.status in ('withdrawn','chosen','declined')) then
    raise exception 'reply status cannot change from % to %', old.status, new.status
      using errcode = '42501';
  end if;
  return new;
end
$$;

revoke all on function public.part_request_replies_guard() from public, anon, authenticated;

drop trigger if exists part_request_replies_guard on public.part_request_replies;
create trigger part_request_replies_guard
  before update on public.part_request_replies
  for each row execute function public.part_request_replies_guard();

create or replace function public.part_request_replies_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

revoke all on function public.part_request_replies_touch() from public, anon, authenticated;

drop trigger if exists part_request_replies_touch on public.part_request_replies;
create trigger part_request_replies_touch
  before update on public.part_request_replies
  for each row execute function public.part_request_replies_touch();

-- First reply moves an open request to offers_received.
create or replace function public.part_request_replies_mark_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.marketplace_part_requests
  set status = 'offers_received'
  where id = new.request_id and status = 'open';
  return new;
end
$$;

revoke all on function public.part_request_replies_mark_request() from public, anon, authenticated;

drop trigger if exists part_request_replies_mark_request on public.part_request_replies;
create trigger part_request_replies_mark_request
  after insert on public.part_request_replies
  for each row execute function public.part_request_replies_mark_request();

-- Withdrawing the last live ('sent') reply returns offers_received to open, so
-- the customer is not told offers arrived when none are left.
create or replace function public.part_request_replies_unmark_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'sent' and new.status = 'withdrawn' then
    update public.marketplace_part_requests r
    set status = 'open'
    where r.id = new.request_id
      and r.status = 'offers_received'
      and not exists (
        select 1 from public.part_request_replies rp
        where rp.request_id = new.request_id
          and rp.status = 'sent'
      );
  end if;
  return new;
end
$$;

revoke all on function public.part_request_replies_unmark_request() from public, anon, authenticated;

drop trigger if exists part_request_replies_unmark_request on public.part_request_replies;
create trigger part_request_replies_unmark_request
  after update of status on public.part_request_replies
  for each row execute function public.part_request_replies_unmark_request();

-- 8. RPC: customer chooses one reply -------------------------------------------
create or replace function public.choose_reply(p_reply_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _request_id uuid;
  _request_status text;
  _reply_status text;
  _supplier_id uuid;
begin
  if _uid is null
     or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select rp.request_id into _request_id
  from public.part_request_replies rp
  where rp.id = p_reply_id;

  if _request_id is null then
    raise exception 'reply not found' using errcode = 'P0002';
  end if;

  -- Lock the request (then the reply, same order everywhere) so two concurrent
  -- choices, or a choice racing a withdraw, cannot both succeed.
  select r.status into _request_status
  from public.marketplace_part_requests r
  where r.id = _request_id and r.customer_id = _uid
  for update;

  if not found then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if _request_status not in ('open','offers_received') then
    raise exception 'a supplier was already chosen or the request is closed'
      using errcode = '55000';
  end if;

  select rp.status, rp.supplier_user_id into _reply_status, _supplier_id
  from public.part_request_replies rp
  where rp.id = p_reply_id and rp.request_id = _request_id
  for update;

  if _reply_status is distinct from 'sent' then
    raise exception 'reply is no longer available' using errcode = 'P0002';
  end if;

  -- A supplier whose approval was revoked after replying cannot be chosen.
  if not public.is_supplier_approved(_supplier_id) then
    raise exception 'reply is no longer available' using errcode = 'P0002';
  end if;

  update public.part_request_replies
  set status = 'chosen'
  where id = p_reply_id and status = 'sent';

  update public.part_request_replies
  set status = 'declined'
  where request_id = _request_id and id <> p_reply_id and status = 'sent';

  update public.marketplace_part_requests
  set status = 'supplier_chosen'
  where id = _request_id;
end
$$;

revoke all on function public.choose_reply(uuid) from public, anon;
grant execute on function public.choose_reply(uuid) to authenticated;

-- 9. RPC: phone for the chosen supplier only -----------------------------------
create or replace function public.request_contact(p_request_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select r.contact_phone
  from public.marketplace_part_requests r
  where r.id = p_request_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    -- a supplier whose approval was revoked gets nothing
    and (select public.is_approved_supplier())
    and exists (
      select 1 from public.part_request_replies rp
      where rp.request_id = r.id
        and rp.supplier_user_id = (select auth.uid())
        and rp.status = 'chosen'
    )
$$;

revoke all on function public.request_contact(uuid) from public, anon;
grant execute on function public.request_contact(uuid) to authenticated;

-- 10. Supplier view of won requests (no contact_phone, no customer_id) ---------
-- Requests where the caller's reply was chosen; the phone still comes only
-- from request_contact().
create or replace view public.supplier_won_requests
with (security_invoker = false, security_barrier = true)
as
  select
    r.id,
    r.part_name,
    r.vehicle_make,
    r.vehicle_model,
    r.vehicle_year,
    r.service_area,
    r.fulfillment_type,
    r.notes,
    r.status,
    r.created_at,
    rp.id as reply_id
  from public.marketplace_part_requests r
  join public.part_request_replies rp on rp.request_id = r.id
  where rp.supplier_user_id = (select auth.uid())
    and rp.status = 'chosen'
    and (select public.is_approved_supplier());

revoke all on public.supplier_won_requests from public, anon, authenticated;
grant select on public.supplier_won_requests to authenticated;

drop policy if exists part_request_attachments_read on public.part_request_attachments;
create policy part_request_attachments_read
  on public.part_request_attachments for select to authenticated
  using (
    owner_id = (select auth.uid())
    or ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from public.supplier_open_requests v
      where v.id = part_request_attachments.request_id
    )
    or exists (
      select 1 from public.supplier_won_requests w
      where w.id = part_request_attachments.request_id
    )
  );

-- 11. Private photo bucket and storage policies ---------------------------------
-- Path: {customer_id}/{request_id}/{uuid}.{ext}. Size and type limits are
-- enforced by the Storage API from the bucket settings.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('part-request-photos', 'part-request-photos', false, 5242880,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists part_request_photos_owner_insert on storage.objects;
create policy part_request_photos_owner_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'part-request-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and exists (
      select 1 from public.marketplace_part_requests r
      where r.id::text = (storage.foldername(name))[2]
        and r.customer_id = (select auth.uid())
    )
  );

drop policy if exists part_request_photos_owner_read on storage.objects;
create policy part_request_photos_owner_read
  on storage.objects for select to authenticated
  using (
    bucket_id = 'part-request-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Owner may rename/overwrite only within own folder and own request.
drop policy if exists part_request_photos_owner_update on storage.objects;
create policy part_request_photos_owner_update
  on storage.objects for update to authenticated
  using (
    bucket_id = 'part-request-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'part-request-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and exists (
      select 1 from public.marketplace_part_requests r
      where r.id::text = (storage.foldername(name))[2]
        and r.customer_id = (select auth.uid())
    )
  );

drop policy if exists part_request_photos_owner_delete on storage.objects;
create policy part_request_photos_owner_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'part-request-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists part_request_photos_supplier_read on storage.objects;
create policy part_request_photos_supplier_read
  on storage.objects for select to authenticated
  using (
    bucket_id = 'part-request-photos'
    and (
      exists (
        select 1 from public.supplier_open_requests v
        where v.id::text = (storage.foldername(name))[2]
      )
      or exists (
        select 1 from public.supplier_won_requests w
        where w.id::text = (storage.foldername(name))[2]
      )
    )
  );

drop policy if exists part_request_photos_admin_read on storage.objects;
create policy part_request_photos_admin_read
  on storage.objects for select to authenticated
  using (
    bucket_id = 'part-request-photos'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

-- 12. AI assist daily quota ----------------------------------------------------
-- One row per user per UTC day. No client grants and no policies: it is
-- written only by consume_ai_quota().
create table if not exists public.ai_assist_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  used integer not null default 0,
  primary key (user_id, day),
  constraint ai_assist_usage_used_check check (used >= 0)
);

alter table public.ai_assist_usage enable row level security;
revoke all on public.ai_assist_usage from public, anon, authenticated;

-- Counts one AI suggestion and returns true while the caller is under 20 for
-- the current UTC day. The upsert is atomic: concurrent calls queue on the row
-- and re-check the limit, so it cannot be overshot.
create or replace function public.consume_ai_quota()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
begin
  if _uid is null
     or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    return false;
  end if;

  insert into public.ai_assist_usage as u (user_id, day, used)
  values (_uid, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update
    set used = u.used + 1
    where u.used < 20;

  return found;
end
$$;

revoke all on function public.consume_ai_quota() from public, anon;
grant execute on function public.consume_ai_quota() to authenticated;

reset lock_timeout;
