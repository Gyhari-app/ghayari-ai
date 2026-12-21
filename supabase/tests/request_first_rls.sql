-- RLS and RPC security tests for the request-first marketplace.
-- Runs in one transaction and ends with ROLLBACK, so it leaves no data behind.
-- Each check raises an exception (and psql stops) on failure; on success the
-- last notice is: ALL RLS CHECKS PASSED.
--
-- Users are impersonated the way PostgREST does it:
--   set local role authenticated; set local request.jwt.claims = '{...}';
-- Run as a superuser (the role that owns the tables), e.g. via run-local.sh.

\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

begin;

-- Fixture ids --------------------------------------------------------------------
-- c1 / c2   customers            11111111-... / 22222222-...
-- sa / sb   approved suppliers   aaaaaaaa-... / bbbbbbbb-...
-- sp        pending supplier     cccccccc-...
-- sr        rejected supplier    dddddddd-...
-- ad        admin                eeeeeeee-...
-- an        anonymous user       ffffffff-...
-- r1 c1 open, r2 c2 open, r3 c1 closed (legacy status)
\set c1_claims '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","is_anonymous":false}'
\set c2_claims '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated","is_anonymous":false}'
\set sa_claims '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated","is_anonymous":false}'
\set sb_claims '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated","is_anonymous":false}'
\set sp_claims '{"sub":"cccccccc-cccc-cccc-cccc-cccccccccccc","role":"authenticated","is_anonymous":false}'
\set sr_claims '{"sub":"dddddddd-dddd-dddd-dddd-dddddddddddd","role":"authenticated","is_anonymous":false}'
\set ad_claims '{"sub":"eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee","role":"authenticated","is_anonymous":false,"app_metadata":{"role":"admin"}}'
\set an_claims '{"sub":"ffffffff-ffff-ffff-ffff-ffffffffffff","role":"authenticated","is_anonymous":true}'
-- supplier A's own id, but an anonymous session
\set sa_anon_claims '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated","is_anonymous":true}'
-- customer c1's own id, but an anonymous session
\set c1_anon_claims '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","is_anonymous":true}'

insert into auth.users (id, email, is_anonymous) values
  ('11111111-1111-1111-1111-111111111111', 'c1@test.local', false),
  ('22222222-2222-2222-2222-222222222222', 'c2@test.local', false),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'sa@test.local', false),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'sb@test.local', false),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'sp@test.local', false),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'sr@test.local', false),
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'ad@test.local', false),
  ('ffffffff-ffff-ffff-ffff-ffffffffffff', null, true);

insert into public.supplier_applications
  (user_id, business_name, contact_name, email, phone, emirate, status) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Supplier A', 'A', 'sa@test.local', '0500000001', 'abu_dhabi', 'approved'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Supplier B', 'B', 'sb@test.local', '0500000002', 'dubai', 'approved'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Supplier P', 'P', 'sp@test.local', '0500000003', 'dubai', 'pending'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Supplier R', 'R', 'sr@test.local', '0500000004', 'dubai', 'rejected');

insert into public.customer_vehicles (id, owner_id, make, model, year) values
  ('0000000c-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'Toyota', 'Camry', 2018),
  ('0000000c-0000-0000-0000-0000000000c2', '22222222-2222-2222-2222-222222222222', 'Nissan', 'Patrol', 2020);

insert into public.marketplace_part_requests
  (id, customer_id, part_name, vehicle_make, vehicle_model, vehicle_year, contact_phone, status, vehicle_id) values
  ('10000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Front brake pads', 'Toyota', 'Camry', 2018, '+971500000111', 'open', '0000000c-0000-0000-0000-0000000000c1'),
  ('10000000-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'Oil filter', 'Nissan', 'Patrol', 2020, '+971500000222', 'open', null),
  ('10000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Old request', 'Toyota', 'Camry', 2018, '+971500000111', 'closed', null);

-- 0. Schema-level guarantees ----------------------------------------------------
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name in ('supplier_open_requests','supplier_won_requests')
      and column_name in ('contact_phone','customer_id','vehicle_id')
  ) then
    raise exception 'FAIL (0): a supplier view exposes phone/customer columns';
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'supplier_won_requests'
                   and column_name = 'reply_id') then
    raise exception 'FAIL (0): supplier_won_requests has no reply_id';
  end if;

  if has_table_privilege('anon', 'public.marketplace_part_requests', 'select,insert,update,delete')
     or has_table_privilege('anon', 'public.customer_vehicles', 'select,insert,update,delete')
     or has_table_privilege('anon', 'public.part_request_attachments', 'select,insert,update,delete')
     or has_table_privilege('anon', 'public.part_request_replies', 'select,insert,update,delete')
     or has_table_privilege('anon', 'public.supplier_open_requests', 'select')
     or has_table_privilege('anon', 'public.supplier_won_requests', 'select') then
    raise exception 'FAIL (0): anon has privileges on request-first tables/view';
  end if;

  if has_function_privilege('anon', 'public.choose_reply(uuid)', 'execute')
     or has_function_privilege('anon', 'public.request_contact(uuid)', 'execute')
     or has_function_privilege('anon', 'public.is_approved_supplier()', 'execute')
     or has_function_privilege('anon', 'public.is_supplier_approved(uuid)', 'execute') then
    raise exception 'FAIL (0): anon can execute request-first RPCs';
  end if;

  if has_table_privilege('authenticated', 'public.marketplace_part_requests', 'update')
     or has_table_privilege('authenticated', 'public.marketplace_part_requests', 'delete') then
    raise exception 'FAIL (0): authenticated gained UPDATE/DELETE on marketplace_part_requests';
  end if;

  if not exists (
    select 1 from storage.buckets
    where id = 'part-request-photos' and public = false
      and file_size_limit = 5242880
      and allowed_mime_types = array['image/jpeg','image/png','image/webp']
  ) then
    raise exception 'FAIL (0): part-request-photos bucket missing or misconfigured';
  end if;

  raise notice 'PASS (0) schema: supplier views have no phone/customer column, anon has no privileges, bucket private 5MB jpeg/png/webp';
end
$$;

-- (a) anonymous cannot create requests ------------------------------------------
set local role anon;
do $$
declare ok boolean := false;
begin
  begin
    insert into public.marketplace_part_requests (customer_id, part_name, vehicle_make, vehicle_model, contact_phone)
    values ('ffffffff-ffff-ffff-ffff-ffffffffffff', 'Spark plug', 'Kia', 'Rio', '+971500000999');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (a): anon role inserted a request'; end if;

  ok := false;
  begin
    perform 1 from public.supplier_open_requests;
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (a): anon role read supplier_open_requests'; end if;

  ok := false;
  begin
    perform public.request_contact('10000000-0000-0000-0000-000000000001');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (a): anon role executed request_contact'; end if;
  raise notice 'PASS (a1) anon role: no insert, no view, no RPC';
end
$$;
reset role;

set local request.jwt.claims = :'an_claims';
set local role authenticated;
do $$
declare ok boolean := false;
begin
  begin
    insert into public.marketplace_part_requests (customer_id, part_name, vehicle_make, vehicle_model, contact_phone)
    values ('ffffffff-ffff-ffff-ffff-ffffffffffff', 'Spark plug', 'Kia', 'Rio', '+971500000999');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (a): anonymous-claim user inserted a request'; end if;

  ok := false;
  begin
    insert into public.customer_vehicles (owner_id, make, model)
    values ('ffffffff-ffff-ffff-ffff-ffffffffffff', 'Kia', 'Rio');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (a): anonymous-claim user inserted a vehicle'; end if;
  raise notice 'PASS (a2) anonymous-claim user cannot insert request or vehicle';
end
$$;
reset role;

-- (b) customers create and read only their own requests --------------------------
set local request.jwt.claims = :'c1_claims';
set local role authenticated;
do $$
declare ok boolean := false; n int;
begin
  insert into public.marketplace_part_requests
    (id, customer_id, part_name, vehicle_make, vehicle_model, contact_phone, vehicle_id)
  values ('10000000-0000-0000-0000-000000000004', '11111111-1111-1111-1111-111111111111',
          'Air filter', 'Toyota', 'Camry', '+971500000111', '0000000c-0000-0000-0000-0000000000c1');

  begin
    insert into public.marketplace_part_requests (customer_id, part_name, vehicle_make, vehicle_model, contact_phone, vehicle_id)
    values ('11111111-1111-1111-1111-111111111111', 'Air filter', 'Nissan', 'Patrol', '+971500000111',
            '0000000c-0000-0000-0000-0000000000c2');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (b): customer linked a request to another customer''s car'; end if;

  ok := false;
  begin
    insert into public.marketplace_part_requests (customer_id, part_name, vehicle_make, vehicle_model, contact_phone)
    values ('22222222-2222-2222-2222-222222222222', 'Air filter', 'Kia', 'Rio', '+971500000111');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (b): customer inserted a request for someone else'; end if;

  ok := false;
  begin
    insert into public.marketplace_part_requests (customer_id, part_name, vehicle_make, vehicle_model, contact_phone, status)
    values ('11111111-1111-1111-1111-111111111111', 'Air filter', 'Kia', 'Rio', '+971500000111', 'supplier_chosen');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (b): customer inserted a request with a non-open status'; end if;

  select count(*) into n from public.marketplace_part_requests;
  if n <> 3 then raise exception 'FAIL (b): c1 sees % requests, expected 3 (own only)', n; end if;
  if exists (select 1 from public.marketplace_part_requests
             where customer_id <> '11111111-1111-1111-1111-111111111111') then
    raise exception 'FAIL (b): c1 sees another customer''s request';
  end if;

  select count(*) into n from public.customer_vehicles;
  if n <> 1 then raise exception 'FAIL (b): c1 sees % vehicles, expected 1', n; end if;
  raise notice 'PASS (b) customer inserts own open request with own car only, reads own requests/cars only';
end
$$;
reset role;

set local request.jwt.claims = :'c2_claims';
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from public.marketplace_part_requests;
  if n <> 1 then raise exception 'FAIL (b): c2 sees % requests, expected 1', n; end if;
  raise notice 'PASS (b) second customer sees only own request';
end
$$;
reset role;

-- (c) pending and rejected suppliers see nothing ---------------------------------
set local request.jwt.claims = :'sp_claims';
set local role authenticated;
do $$
declare n int;
begin
  if public.is_approved_supplier() then raise exception 'FAIL (c): pending supplier counted as approved'; end if;
  select count(*) into n from public.supplier_open_requests;
  if n <> 0 then raise exception 'FAIL (c): pending supplier sees % rows in supplier_open_requests', n; end if;
  select count(*) into n from public.marketplace_part_requests;
  if n <> 0 then raise exception 'FAIL (c): pending supplier sees % base requests', n; end if;
  raise notice 'PASS (c) pending supplier sees 0 requests (view and table)';
end
$$;
reset role;

set local request.jwt.claims = :'sr_claims';
set local role authenticated;
do $$
declare n int;
begin
  if public.is_approved_supplier() then raise exception 'FAIL (c): rejected supplier counted as approved'; end if;
  select count(*) into n from public.supplier_open_requests;
  if n <> 0 then raise exception 'FAIL (c): rejected supplier sees % rows in supplier_open_requests', n; end if;
  select count(*) into n from public.marketplace_part_requests;
  if n <> 0 then raise exception 'FAIL (c): rejected supplier sees % base requests', n; end if;
  raise notice 'PASS (c) rejected supplier sees 0 requests (view and table)';
end
$$;
reset role;

set local request.jwt.claims = :'sa_anon_claims';
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from public.supplier_open_requests;
  if n <> 0 then raise exception 'FAIL (c): approved supplier id with anonymous session sees % rows', n; end if;
  raise notice 'PASS (c) approved supplier id in an anonymous session sees 0 requests';
end
$$;
reset role;

-- (d) approved supplier sees open requests, never the phone ----------------------
set local request.jwt.claims = :'sa_claims';
set local role authenticated;
do $$
declare n int; ok boolean := false;
begin
  if not public.is_approved_supplier() then raise exception 'FAIL (d): approved supplier not recognised'; end if;

  select count(*) into n from public.supplier_open_requests;
  if n <> 3 then raise exception 'FAIL (d): approved supplier sees % open requests, expected 3', n; end if;
  if exists (select 1 from public.supplier_open_requests where id = '10000000-0000-0000-0000-000000000003') then
    raise exception 'FAIL (d): approved supplier sees a closed request';
  end if;

  select count(*) into n from public.marketplace_part_requests;
  if n <> 0 then raise exception 'FAIL (d): approved supplier reads % rows of the base table (phone path)', n; end if;

  begin
    execute 'select contact_phone from public.supplier_open_requests';
  exception when undefined_column then ok := true;
  end;
  if not ok then raise exception 'FAIL (d): contact_phone selectable through the view'; end if;

  if public.request_contact('10000000-0000-0000-0000-000000000001') is not null then
    raise exception 'FAIL (d): request_contact returned a phone before any choice';
  end if;
  raise notice 'PASS (d) approved supplier sees open requests only, no phone via view, table or RPC';
end
$$;
reset role;

-- (e) reply rules -----------------------------------------------------------------
set local request.jwt.claims = :'sa_claims';
set local role authenticated;
do $$
declare ok boolean := false;
begin
  insert into public.part_request_replies (id, request_id, supplier_user_id, price, availability_status, lead_time_hours, note)
  values ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001',
          'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 180, 'in_stock', 24, 'Original Toyota');
  insert into public.part_request_replies (id, request_id, supplier_user_id, price, availability_status)
  values ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000002',
          'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', null, 'on_request');

  begin
    insert into public.part_request_replies (request_id, supplier_user_id, price)
    values ('10000000-0000-0000-0000-000000000004', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 10);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (e): supplier A inserted a reply as supplier B'; end if;

  ok := false;
  begin
    insert into public.part_request_replies (request_id, supplier_user_id, price)
    values ('10000000-0000-0000-0000-000000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 10);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (e): supplier replied to a closed request'; end if;

  ok := false;
  begin
    insert into public.part_request_replies (request_id, supplier_user_id, price, status)
    values ('10000000-0000-0000-0000-000000000004', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 10, 'chosen');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (e): supplier inserted a reply already marked chosen'; end if;

  ok := false;
  begin
    insert into public.part_request_replies (request_id, supplier_user_id, price, currency_code)
    values ('10000000-0000-0000-0000-000000000004', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', -5, 'AED');
  exception when check_violation then ok := true;
  end;
  if not ok then raise exception 'FAIL (e): negative price accepted'; end if;
  raise notice 'PASS (e1) approved supplier replies as self only, to open requests only, status sent, price >= 0';
end
$$;
reset role;

set local request.jwt.claims = :'sb_claims';
set local role authenticated;
do $$
declare n int;
begin
  insert into public.part_request_replies (id, request_id, supplier_user_id, price, availability_status)
  values ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000001',
          'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 150, 'low_stock');

  select count(*) into n from public.part_request_replies
  where supplier_user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if n <> 0 then raise exception 'FAIL (e): supplier B can read % of supplier A''s replies', n; end if;
  select count(*) into n from public.part_request_replies;
  if n <> 1 then raise exception 'FAIL (e): supplier B sees % replies, expected only own (1)', n; end if;
  raise notice 'PASS (e2) supplier B cannot read supplier A''s replies';
end
$$;
reset role;

set local request.jwt.claims = :'sa_claims';
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from public.part_request_replies
  where supplier_user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  if n <> 0 then raise exception 'FAIL (e): supplier A can read % of supplier B''s replies', n; end if;
  raise notice 'PASS (e3) supplier A cannot read supplier B''s replies';
end
$$;
reset role;

-- Non-approved, anonymous and customer users cannot reply.
set local request.jwt.claims = :'sp_claims';
set local role authenticated;
do $$
declare ok boolean := false;
begin
  begin
    insert into public.part_request_replies (request_id, supplier_user_id, price)
    values ('10000000-0000-0000-0000-000000000004', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 10);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (e): pending supplier inserted a reply'; end if;
  raise notice 'PASS (e4) pending supplier cannot reply';
end
$$;
reset role;

set local request.jwt.claims = :'sr_claims';
set local role authenticated;
do $$
declare ok boolean := false;
begin
  begin
    insert into public.part_request_replies (request_id, supplier_user_id, price)
    values ('10000000-0000-0000-0000-000000000004', 'dddddddd-dddd-dddd-dddd-dddddddddddd', 10);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (e): rejected supplier inserted a reply'; end if;
  raise notice 'PASS (e5) rejected supplier cannot reply';
end
$$;
reset role;

set local request.jwt.claims = :'sa_anon_claims';
set local role authenticated;
do $$
declare ok boolean := false;
begin
  begin
    insert into public.part_request_replies (request_id, supplier_user_id, price)
    values ('10000000-0000-0000-0000-000000000004', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 10);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (e): anonymous session inserted a reply'; end if;
  raise notice 'PASS (e6) anonymous-claim session cannot reply (even with an approved supplier id)';
end
$$;
reset role;

set local request.jwt.claims = :'c2_claims';
set local role authenticated;
do $$
declare ok boolean := false;
begin
  begin
    insert into public.part_request_replies (request_id, supplier_user_id, price)
    values ('10000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 10);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (e): customer (not a supplier) inserted a reply'; end if;
  raise notice 'PASS (e7) customer who is not a supplier cannot reply';
end
$$;
reset role;

-- First reply moved the requests to offers_received; they stay visible.
do $$
begin
  if (select status from public.marketplace_part_requests where id = '10000000-0000-0000-0000-000000000001') <> 'offers_received'
     or (select status from public.marketplace_part_requests where id = '10000000-0000-0000-0000-000000000002') <> 'offers_received'
     or (select status from public.marketplace_part_requests where id = '10000000-0000-0000-0000-000000000004') <> 'open' then
    raise exception 'FAIL (e): first reply did not move request to offers_received';
  end if;
  raise notice 'PASS (e8) first reply sets request status offers_received';
end
$$;

-- (f) customers see replies on their own requests only ---------------------------
set local request.jwt.claims = :'c1_claims';
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from public.part_request_replies
  where request_id = '10000000-0000-0000-0000-000000000001';
  if n <> 2 then raise exception 'FAIL (f): c1 sees % replies on own request, expected 2', n; end if;
  select count(*) into n from public.part_request_replies;
  if n <> 2 then raise exception 'FAIL (f): c1 sees % replies in total, expected 2', n; end if;
  raise notice 'PASS (f1) customer sees all replies on own request and no others';
end
$$;
reset role;

set local request.jwt.claims = :'c2_claims';
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from public.part_request_replies
  where request_id = '10000000-0000-0000-0000-000000000001';
  if n <> 0 then raise exception 'FAIL (f): c2 sees % replies on c1''s request', n; end if;
  select count(*) into n from public.part_request_replies;
  if n <> 1 then raise exception 'FAIL (f): c2 sees % replies, expected 1 (own request)', n; end if;
  raise notice 'PASS (f2) other customer sees no replies on someone else''s request';
end
$$;
reset role;

-- (g) one reply per supplier per request; a sent reply is immutable ---------------
set local request.jwt.claims = :'sa_claims';
set local role authenticated;
do $$
declare ok boolean := false; n int;
begin
  begin
    insert into public.part_request_replies (request_id, supplier_user_id, price)
    values ('10000000-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 170);
  exception when unique_violation then ok := true;
  end;
  if not ok then raise exception 'FAIL (g): second reply by the same supplier accepted'; end if;

  ok := false;
  begin
    update public.part_request_replies set price = 999
    where id = '20000000-0000-0000-0000-0000000000a1';
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (g): supplier changed the price of a sent reply'; end if;

  ok := false;
  begin
    update public.part_request_replies set note = 'Updated note'
    where id = '20000000-0000-0000-0000-0000000000a2';
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (g): supplier changed the note of a sent reply'; end if;

  update public.part_request_replies set status = 'withdrawn'
  where id = '20000000-0000-0000-0000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL (g): supplier A withdrew supplier B''s reply'; end if;

  ok := false;
  begin
    update public.part_request_replies set status = 'chosen'
    where id = '20000000-0000-0000-0000-0000000000a2';
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (g): supplier marked own reply chosen'; end if;

  ok := false;
  begin
    update public.part_request_replies set request_id = '10000000-0000-0000-0000-000000000004'
    where id = '20000000-0000-0000-0000-0000000000a2';
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (g): supplier moved a reply to another request'; end if;

  if (select price from public.part_request_replies where id = '20000000-0000-0000-0000-0000000000a1') <> 180 then
    raise exception 'FAIL (g): reply price changed';
  end if;
  raise notice 'PASS (g1) unique reply per supplier; sent reply price/note/request cannot change; no self-choose';

  -- Withdraw (positive): reply to r4, then withdraw it.
  insert into public.part_request_replies (id, request_id, supplier_user_id, price, availability_status)
  values ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000004',
          'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 90, 'in_stock');
  update public.part_request_replies set status = 'withdrawn'
  where id = '20000000-0000-0000-0000-0000000000a4';
  get diagnostics n = row_count;
  if n <> 1 or (select status from public.part_request_replies
                where id = '20000000-0000-0000-0000-0000000000a4') <> 'withdrawn' then
    raise exception 'FAIL (g): supplier could not withdraw own sent reply';
  end if;

  update public.part_request_replies set status = 'sent'
  where id = '20000000-0000-0000-0000-0000000000a4';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL (g): withdrawn reply was re-sent'; end if;
  raise notice 'PASS (g2) supplier can withdraw own sent reply, and cannot revive it';
end
$$;
reset role;

-- The guard trigger binds even the table owner (bypasses RLS and grants).
do $$
declare ok boolean := false;
begin
  begin
    update public.part_request_replies set price = 1
    where id = '20000000-0000-0000-0000-0000000000a2';
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (g): guard trigger allowed a price change'; end if;

  ok := false;
  begin
    update public.part_request_replies set status = 'sent'
    where id = '20000000-0000-0000-0000-0000000000a4';
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (g): guard trigger allowed withdrawn -> sent'; end if;
  raise notice 'PASS (g3) guard trigger rejects content edits and illegal status moves for any role';
end
$$;

-- Withdrawn reply cannot be chosen.
set local request.jwt.claims = :'c1_claims';
set local role authenticated;
do $$
declare ok boolean := false;
begin
  begin
    perform public.choose_reply('20000000-0000-0000-0000-0000000000a4');
  exception when no_data_found then ok := true;
  end;
  if not ok then raise exception 'FAIL (g): withdrawn reply was chosen'; end if;
  raise notice 'PASS (g4) choose_reply on a withdrawn (non-sent) reply fails';
end
$$;
reset role;

-- Withdrawing the only (last 'sent') reply returned r4 to open, and the failed
-- choice above did not move it.
do $$
begin
  if (select status from public.marketplace_part_requests where id = '10000000-0000-0000-0000-000000000004') <> 'open' then
    raise exception 'FAIL (withdraw): withdrawing the last sent reply left r4 at %, expected open',
      (select status from public.marketplace_part_requests where id = '10000000-0000-0000-0000-000000000004');
  end if;
  raise notice 'PASS (withdraw1) withdrawing the last sent reply returns the request to open';
end
$$;
reset role;

-- Supplier cannot reply to own request (supplier A is also a customer here).
insert into public.marketplace_part_requests
  (id, customer_id, part_name, vehicle_make, vehicle_model, contact_phone)
values ('10000000-0000-0000-0000-000000000005', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        'Wiper blade', 'Kia', 'Rio', '+971500000555');
set local request.jwt.claims = :'sa_claims';
set local role authenticated;
do $$
declare ok boolean := false;
begin
  if not exists (select 1 from public.supplier_open_requests where id = '10000000-0000-0000-0000-000000000005') then
    raise exception 'FAIL (g): own open request missing from the view (test setup)';
  end if;
  begin
    insert into public.part_request_replies (request_id, supplier_user_id, price)
    values ('10000000-0000-0000-0000-000000000005', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 10);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (g): supplier replied to own request'; end if;
  raise notice 'PASS (g5) supplier cannot reply to own request';
end
$$;
reset role;
delete from public.marketplace_part_requests where id = '10000000-0000-0000-0000-000000000005';

-- Customer cannot hand a car to another owner.
set local request.jwt.claims = :'c1_claims';
set local role authenticated;
do $$
declare ok boolean := false; n int;
begin
  update public.customer_vehicles set model = 'Camry Hybrid'
  where id = '0000000c-0000-0000-0000-0000000000c1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL (g): customer could not edit own car'; end if;

  begin
    update public.customer_vehicles set owner_id = '22222222-2222-2222-2222-222222222222'
    where id = '0000000c-0000-0000-0000-0000000000c1';
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (g): customer moved a car to another owner'; end if;

  update public.customer_vehicles set model = 'x'
  where id = '0000000c-0000-0000-0000-0000000000c2';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL (g): customer edited another customer''s car'; end if;
  raise notice 'PASS (g6) customer edits own car only and cannot move it to another owner';
end
$$;
reset role;

-- Photos: attachments table and storage ------------------------------------------
set local request.jwt.claims = :'c1_claims';
set local role authenticated;
do $$
declare ok boolean := false; n int;
begin
  insert into storage.objects (bucket_id, name, owner)
  values ('part-request-photos',
          '11111111-1111-1111-1111-111111111111/10000000-0000-0000-0000-000000000001/p1.jpg',
          '11111111-1111-1111-1111-111111111111');
  insert into public.part_request_attachments (request_id, owner_id, storage_path)
  values ('10000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
          '11111111-1111-1111-1111-111111111111/10000000-0000-0000-0000-000000000001/p1.jpg');

  begin
    insert into storage.objects (bucket_id, name, owner)
    values ('part-request-photos',
            '11111111-1111-1111-1111-111111111111/10000000-0000-0000-0000-000000000002/x.jpg',
            '11111111-1111-1111-1111-111111111111');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (photo): customer uploaded under another customer''s request'; end if;

  select count(*) into n from storage.objects where bucket_id = 'part-request-photos';
  if n <> 1 then raise exception 'FAIL (photo): owner reads % own photos, expected 1', n; end if;

  -- Owner UPDATE (rename/overwrite) stays inside own folder and own request.
  update storage.objects
  set name = '11111111-1111-1111-1111-111111111111/10000000-0000-0000-0000-000000000001/p1-renamed.jpg'
  where name = '11111111-1111-1111-1111-111111111111/10000000-0000-0000-0000-000000000001/p1.jpg';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL (photo): owner could not rename own photo'; end if;

  ok := false;
  begin
    update storage.objects
    set name = '22222222-2222-2222-2222-222222222222/10000000-0000-0000-0000-000000000002/moved.jpg'
    where bucket_id = 'part-request-photos';
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (photo): owner moved a photo into another customer''s folder'; end if;

  ok := false;
  begin
    update storage.objects
    set name = '11111111-1111-1111-1111-111111111111/10000000-0000-0000-0000-000000000002/moved.jpg'
    where bucket_id = 'part-request-photos';
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (photo): owner moved a photo under another customer''s request'; end if;

  update storage.objects
  set name = '11111111-1111-1111-1111-111111111111/10000000-0000-0000-0000-000000000001/p1.jpg'
  where name = '11111111-1111-1111-1111-111111111111/10000000-0000-0000-0000-000000000001/p1-renamed.jpg';
  raise notice 'PASS (photo1) owner can upload, read and rename photos under own request path only';
end
$$;
reset role;

set local request.jwt.claims = :'c1_anon_claims';
set local role authenticated;
do $$
declare ok boolean := false;
begin
  begin
    insert into storage.objects (bucket_id, name, owner)
    values ('part-request-photos',
            '11111111-1111-1111-1111-111111111111/10000000-0000-0000-0000-000000000001/anon.jpg',
            '11111111-1111-1111-1111-111111111111');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (photo): anonymous session uploaded a photo'; end if;
  raise notice 'PASS (photo2) anonymous-claim session cannot upload';
end
$$;
reset role;

set local request.jwt.claims = :'c2_claims';
set local role authenticated;
do $$
declare ok boolean := false; n int;
begin
  begin
    insert into storage.objects (bucket_id, name, owner)
    values ('part-request-photos',
            '11111111-1111-1111-1111-111111111111/10000000-0000-0000-0000-000000000001/x.jpg',
            '22222222-2222-2222-2222-222222222222');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (photo): other customer uploaded into c1''s folder'; end if;

  ok := false;
  begin
    insert into storage.objects (bucket_id, name, owner)
    values ('part-request-photos',
            '22222222-2222-2222-2222-222222222222/10000000-0000-0000-0000-000000000001/x.jpg',
            '22222222-2222-2222-2222-222222222222');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (photo): other customer uploaded against c1''s request id'; end if;

  ok := false;
  begin
    insert into public.part_request_attachments (request_id, owner_id, storage_path)
    values ('10000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222',
            '22222222-2222-2222-2222-222222222222/10000000-0000-0000-0000-000000000001/x.jpg');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (photo): other customer attached to c1''s request'; end if;

  select count(*) into n from storage.objects where bucket_id = 'part-request-photos';
  if n <> 0 then raise exception 'FAIL (photo): other customer reads % of c1''s photos', n; end if;
  update storage.objects set name = name || '.x' where bucket_id = 'part-request-photos';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL (photo): other customer updated c1''s photo'; end if;
  select count(*) into n from public.part_request_attachments;
  if n <> 0 then raise exception 'FAIL (photo): other customer reads % attachment rows', n; end if;
  raise notice 'PASS (photo3) other customer cannot upload, attach or read c1''s photos';
end
$$;
reset role;

set local request.jwt.claims = :'sb_claims';
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from storage.objects where bucket_id = 'part-request-photos';
  if n <> 1 then raise exception 'FAIL (photo): approved supplier reads % photos of an open request, expected 1', n; end if;
  select count(*) into n from public.part_request_attachments;
  if n <> 1 then raise exception 'FAIL (photo): approved supplier reads % attachment rows, expected 1', n; end if;
  raise notice 'PASS (photo4) approved supplier can read photos of an open request';
end
$$;
reset role;

set local request.jwt.claims = :'sp_claims';
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from storage.objects where bucket_id = 'part-request-photos';
  if n <> 0 then raise exception 'FAIL (photo): pending supplier reads % photos', n; end if;
  select count(*) into n from public.part_request_attachments;
  if n <> 0 then raise exception 'FAIL (photo): pending supplier reads % attachment rows', n; end if;
  raise notice 'PASS (photo5) pending supplier cannot read photos';
end
$$;
reset role;

set local request.jwt.claims = :'sr_claims';
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from storage.objects where bucket_id = 'part-request-photos';
  if n <> 0 then raise exception 'FAIL (photo): rejected supplier reads % photos', n; end if;
  raise notice 'PASS (photo6) rejected supplier cannot read photos';
end
$$;
reset role;

-- (h) no phone before a choice; (i) only the owner can choose ---------------------
set local request.jwt.claims = :'sb_claims';
set local role authenticated;
do $$
begin
  if public.request_contact('10000000-0000-0000-0000-000000000001') is not null then
    raise exception 'FAIL (h): supplier B got the phone before any choice';
  end if;
  raise notice 'PASS (h1) request_contact is null for suppliers before choose_reply';
end
$$;
reset role;

set local request.jwt.claims = :'c2_claims';
set local role authenticated;
do $$
declare ok boolean := false;
begin
  begin
    perform public.choose_reply('20000000-0000-0000-0000-0000000000a1');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (i): another customer chose a reply on c1''s request'; end if;
  raise notice 'PASS (i1) choose_reply by another customer fails';
end
$$;
reset role;

set local request.jwt.claims = :'c1_anon_claims';
set local role authenticated;
do $$
declare ok boolean := false;
begin
  begin
    perform public.choose_reply('20000000-0000-0000-0000-0000000000a1');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (i): anonymous session chose a reply'; end if;
  raise notice 'PASS (i2) choose_reply in an anonymous session fails';
end
$$;
reset role;

do $$
begin
  if exists (select 1 from public.part_request_replies
             where status <> 'sent' and id <> '20000000-0000-0000-0000-0000000000a4')
     or (select status from public.marketplace_part_requests where id = '10000000-0000-0000-0000-000000000001') <> 'offers_received' then
    raise exception 'FAIL (i): a failed choose_reply changed data';
  end if;
  raise notice 'PASS (i3) failed choose_reply attempts changed nothing';
end
$$;

-- Owner chooses supplier A.
set local request.jwt.claims = :'c1_claims';
set local role authenticated;
select public.choose_reply('20000000-0000-0000-0000-0000000000a1') \gset
do $$
declare ok boolean := false;
begin
  -- Second choice on the same request is refused (other reply is now declined).
  begin
    perform public.choose_reply('20000000-0000-0000-0000-0000000000b1');
  exception when no_data_found or object_not_in_prerequisite_state then ok := true;
  end;
  if not ok then raise exception 'FAIL (i): a second choose_reply succeeded'; end if;

  ok := false;
  begin
    perform public.choose_reply('20000000-0000-0000-0000-0000000000a1');
  exception when no_data_found or object_not_in_prerequisite_state then ok := true;
  end;
  if not ok then raise exception 'FAIL (i): choosing the already-chosen reply again succeeded'; end if;

  if public.request_contact('10000000-0000-0000-0000-000000000001') is not null then
    raise exception 'FAIL (h): customer (not a supplier) got a phone via request_contact';
  end if;
  raise notice 'PASS (i4) second choose_reply is refused';
end
$$;
reset role;

do $$
begin
  if (select status from public.part_request_replies where id = '20000000-0000-0000-0000-0000000000a1') <> 'chosen'
     or (select status from public.part_request_replies where id = '20000000-0000-0000-0000-0000000000b1') <> 'declined'
     or (select status from public.part_request_replies where id = '20000000-0000-0000-0000-0000000000a2') <> 'sent'
     or (select status from public.marketplace_part_requests where id = '10000000-0000-0000-0000-000000000001') <> 'supplier_chosen'
     or (select status from public.marketplace_part_requests where id = '10000000-0000-0000-0000-000000000002') <> 'offers_received' then
    raise exception 'FAIL (i): choose_reply produced wrong statuses';
  end if;
  raise notice 'PASS (i5) choose_reply: chosen / declined / supplier_chosen, other requests untouched';
end
$$;

-- (h) phone goes to the chosen supplier only ----------------------------------------
set local request.jwt.claims = :'sa_claims';
set local role authenticated;
do $$
declare n int;
begin
  if public.request_contact('10000000-0000-0000-0000-000000000001') is distinct from '+971500000111' then
    raise exception 'FAIL (h): chosen supplier did not get the phone';
  end if;
  if public.request_contact('10000000-0000-0000-0000-000000000002') is not null then
    raise exception 'FAIL (h): supplier got the phone of a request where it was not chosen';
  end if;
  select count(*) into n from public.marketplace_part_requests;
  if n <> 0 then raise exception 'FAIL (h): chosen supplier reads % base rows', n; end if;
  if exists (select 1 from public.supplier_open_requests where id = '10000000-0000-0000-0000-000000000001') then
    raise exception 'FAIL (h): request still open to suppliers after a choice';
  end if;
  raise notice 'PASS (h2) chosen supplier gets the phone of that request only; request leaves the open list';

  -- Won view: the chosen supplier sees the request it won, with its reply id.
  select count(*) into n from public.supplier_won_requests;
  if n <> 1 or not exists (
    select 1 from public.supplier_won_requests
    where id = '10000000-0000-0000-0000-000000000001'
      and reply_id = '20000000-0000-0000-0000-0000000000a1'
      and status = 'supplier_chosen'
  ) then
    raise exception 'FAIL (won): chosen supplier sees % won rows, expected r1 with reply a1', n;
  end if;
  -- ...and its photos (row + object), but nothing else.
  select count(*) into n from storage.objects where bucket_id = 'part-request-photos';
  if n <> 1 then raise exception 'FAIL (won): chosen supplier reads % photos of the won request, expected 1', n; end if;
  select count(*) into n from public.part_request_attachments;
  if n <> 1 then raise exception 'FAIL (won): chosen supplier reads % attachment rows, expected 1', n; end if;
  raise notice 'PASS (won1) chosen supplier sees the won request (with reply_id) and its photos';
end
$$;
reset role;

set local request.jwt.claims = :'sb_claims';
set local role authenticated;
do $$
declare n int;
begin
  if public.request_contact('10000000-0000-0000-0000-000000000001') is not null then
    raise exception 'FAIL (h): declined supplier B got the phone';
  end if;
  update public.part_request_replies set status = 'withdrawn'
  where id = '20000000-0000-0000-0000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL (h): declined reply could still be edited'; end if;
  raise notice 'PASS (h3) declined supplier gets no phone and cannot edit the declined reply';

  select count(*) into n from public.supplier_won_requests;
  if n <> 0 then raise exception 'FAIL (won): unchosen supplier sees % won rows', n; end if;
  select count(*) into n from storage.objects where bucket_id = 'part-request-photos';
  if n <> 0 then raise exception 'FAIL (won): unchosen supplier reads % photos of a request no longer open', n; end if;
  select count(*) into n from public.part_request_attachments;
  if n <> 0 then raise exception 'FAIL (won): unchosen supplier reads % attachment rows', n; end if;
  raise notice 'PASS (won2) unchosen supplier sees no won request and no photos once the request is not open';
end
$$;
reset role;

set local request.jwt.claims = :'sp_claims';
set local role authenticated;
do $$
begin
  if public.request_contact('10000000-0000-0000-0000-000000000001') is not null then
    raise exception 'FAIL (h): pending supplier got the phone';
  end if;
  raise notice 'PASS (h4) pending supplier gets no phone';
  if exists (select 1 from public.supplier_won_requests) then
    raise exception 'FAIL (won): pending supplier sees won requests';
  end if;
  raise notice 'PASS (won3) pending supplier sees no won requests';
end
$$;
reset role;

set local request.jwt.claims = :'sa_anon_claims';
set local role authenticated;
do $$
begin
  if public.request_contact('10000000-0000-0000-0000-000000000001') is not null then
    raise exception 'FAIL (h): chosen supplier id in an anonymous session got the phone';
  end if;
  raise notice 'PASS (h5) anonymous session with chosen supplier id gets no phone';
  if exists (select 1 from public.supplier_won_requests) then
    raise exception 'FAIL (won): anonymous session with chosen supplier id sees won requests';
  end if;
  raise notice 'PASS (won4) anonymous session with chosen supplier id sees no won requests';
end
$$;
reset role;

-- Admin sees everything it should ------------------------------------------------------
set local request.jwt.claims = :'ad_claims';
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from public.part_request_replies;
  if n <> 4 then raise exception 'FAIL (admin): admin sees % replies, expected 4', n; end if;
  select count(*) into n from public.marketplace_part_requests;
  if n <> 4 then raise exception 'FAIL (admin): admin sees % requests, expected 4', n; end if;
  select count(*) into n from storage.objects where bucket_id = 'part-request-photos';
  if n <> 1 then raise exception 'FAIL (admin): admin sees % photos, expected 1', n; end if;
  raise notice 'PASS (admin) admin reads all requests, replies and photos';
end
$$;
reset role;

-- Withdrawing a reply that is not the last one keeps offers_received ---------------
set local request.jwt.claims = :'sb_claims';
set local role authenticated;
do $$
declare n int;
begin
  insert into public.part_request_replies (id, request_id, supplier_user_id, price, availability_status)
  values ('20000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000002',
          'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 40, 'in_stock');
  update public.part_request_replies set status = 'withdrawn'
  where id = '20000000-0000-0000-0000-0000000000b2';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL (withdraw): supplier B could not withdraw own reply on r2'; end if;
end
$$;
reset role;

do $$
begin
  if (select status from public.marketplace_part_requests where id = '10000000-0000-0000-0000-000000000002') <> 'offers_received' then
    raise exception 'FAIL (withdraw): r2 left offers_received although supplier A''s reply is still sent';
  end if;
  raise notice 'PASS (withdraw2) withdrawing one of several sent replies keeps offers_received';
end
$$;

-- (revoke) a supplier whose approval is revoked gets nothing -----------------------
-- sv is approved, replies to r6 and r7 (both c2's); c2 chooses the r6 reply; then
-- an admin rejects sv.
\set sv_claims '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated","is_anonymous":false}'
insert into auth.users (id, email, is_anonymous) values
  ('99999999-9999-9999-9999-999999999999', 'sv@test.local', false);
insert into public.supplier_applications
  (user_id, business_name, contact_name, email, phone, emirate, status) values
  ('99999999-9999-9999-9999-999999999999', 'Supplier V', 'V', 'sv@test.local', '0500000009', 'dubai', 'approved');
insert into public.marketplace_part_requests
  (id, customer_id, part_name, vehicle_make, vehicle_model, contact_phone) values
  ('10000000-0000-0000-0000-000000000006', '22222222-2222-2222-2222-222222222222', 'Headlight', 'Nissan', 'Patrol', '+971500000666'),
  ('10000000-0000-0000-0000-000000000007', '22222222-2222-2222-2222-222222222222', 'Tail light', 'Nissan', 'Patrol', '+971500000666');

set local request.jwt.claims = :'sv_claims';
set local role authenticated;
do $$
begin
  insert into public.part_request_replies (id, request_id, supplier_user_id, price, availability_status)
  values ('20000000-0000-0000-0000-0000000000f6', '10000000-0000-0000-0000-000000000006',
          '99999999-9999-9999-9999-999999999999', 300, 'in_stock'),
         ('20000000-0000-0000-0000-0000000000f7', '10000000-0000-0000-0000-000000000007',
          '99999999-9999-9999-9999-999999999999', 200, 'in_stock');
end
$$;
reset role;

set local request.jwt.claims = :'c2_claims';
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from public.part_request_replies
  where supplier_user_id = '99999999-9999-9999-9999-999999999999';
  if n <> 2 then raise exception 'FAIL (revoke): c2 sees % replies of approved supplier V, expected 2 (setup)', n; end if;
  perform public.choose_reply('20000000-0000-0000-0000-0000000000f6');
end
$$;
reset role;

set local request.jwt.claims = :'sv_claims';
set local role authenticated;
do $$
begin
  if public.request_contact('10000000-0000-0000-0000-000000000006') is distinct from '+971500000666' then
    raise exception 'FAIL (revoke): chosen approved supplier V did not get the phone (setup)';
  end if;
end
$$;
reset role;

update public.supplier_applications set status = 'rejected'
where user_id = '99999999-9999-9999-9999-999999999999';

set local request.jwt.claims = :'sv_claims';
set local role authenticated;
do $$
begin
  if public.request_contact('10000000-0000-0000-0000-000000000006') is not null then
    raise exception 'FAIL (revoke): revoked supplier still gets the phone of a request it won';
  end if;
  if exists (select 1 from public.supplier_won_requests) then
    raise exception 'FAIL (revoke): revoked supplier still sees won requests';
  end if;
  if exists (select 1 from public.supplier_open_requests) then
    raise exception 'FAIL (revoke): revoked supplier still sees open requests';
  end if;
  raise notice 'PASS (revoke1) revoked supplier gets no phone and no requests';
end
$$;
reset role;

set local request.jwt.claims = :'c2_claims';
set local role authenticated;
do $$
declare ok boolean := false; n int;
begin
  select count(*) into n from public.part_request_replies
  where supplier_user_id = '99999999-9999-9999-9999-999999999999';
  if n <> 0 then raise exception 'FAIL (revoke): customer still sees % replies of a revoked supplier', n; end if;
  -- Other suppliers' replies are still shown (a2 on r2).
  if not exists (select 1 from public.part_request_replies where id = '20000000-0000-0000-0000-0000000000a2') then
    raise exception 'FAIL (revoke): customer lost the reply of a still-approved supplier';
  end if;
  raise notice 'PASS (revoke2) customer no longer sees a revoked supplier''s replies, still sees approved ones';

  begin
    perform public.choose_reply('20000000-0000-0000-0000-0000000000f7');
  exception when no_data_found then ok := true;
  end;
  if not ok then raise exception 'FAIL (revoke): customer chose the reply of a revoked supplier'; end if;
  raise notice 'PASS (revoke3) choose_reply refuses a revoked supplier''s reply';
end
$$;
reset role;

do $$
begin
  if (select status from public.part_request_replies where id = '20000000-0000-0000-0000-0000000000f7') <> 'sent'
     or (select status from public.marketplace_part_requests where id = '10000000-0000-0000-0000-000000000007') <> 'offers_received' then
    raise exception 'FAIL (revoke): refused choice changed data';
  end if;
  raise notice 'PASS (revoke4) refused choice of a revoked supplier''s reply changed nothing';
end
$$;

-- (quota) AI assist: 20 suggestions per user per UTC day ------------------------
do $$
begin
  if has_function_privilege('anon', 'public.consume_ai_quota()', 'execute') then
    raise exception 'FAIL (quota): anon can execute consume_ai_quota';
  end if;
  if has_table_privilege('anon', 'public.ai_assist_usage', 'select,insert,update,delete')
     or has_table_privilege('authenticated', 'public.ai_assist_usage', 'select,insert,update,delete') then
    raise exception 'FAIL (quota): a client role has privileges on ai_assist_usage';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.ai_assist_usage'::regclass) then
    raise exception 'FAIL (quota): RLS is off on ai_assist_usage';
  end if;
end
$$;

-- yesterday's exhausted quota must not count against today
insert into public.ai_assist_usage (user_id, day, used) values
  ('11111111-1111-1111-1111-111111111111', (now() at time zone 'utc')::date - 1, 20);

set local role anon;
do $$
declare ok boolean := false;
begin
  begin
    perform public.consume_ai_quota();
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (quota): anon role executed consume_ai_quota'; end if;
end
$$;
reset role;

set local request.jwt.claims = :'c1_anon_claims';
set local role authenticated;
do $$
begin
  if public.consume_ai_quota() is distinct from false then
    raise exception 'FAIL (quota): anonymous session got quota';
  end if;
end
$$;
reset role;

-- authenticated role without a user id
set local request.jwt.claims = '{"role":"authenticated"}';
set local role authenticated;
do $$
begin
  if public.consume_ai_quota() is distinct from false then
    raise exception 'FAIL (quota): a session without a user got quota';
  end if;
end
$$;
reset role;

set local request.jwt.claims = :'c1_claims';
set local role authenticated;
do $$
declare ok boolean;
begin
  for i in 1..20 loop
    if public.consume_ai_quota() is distinct from true then
      raise exception 'FAIL (quota): call % of 20 was refused', i;
    end if;
  end loop;
  if public.consume_ai_quota() is distinct from false then
    raise exception 'FAIL (quota): the 21st call was allowed';
  end if;

  ok := false;
  begin
    perform 1 from public.ai_assist_usage;
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (quota): client read ai_assist_usage'; end if;

  ok := false;
  begin
    insert into public.ai_assist_usage (user_id, day, used)
    values ('11111111-1111-1111-1111-111111111111', date '2000-01-01', 0);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (quota): client inserted into ai_assist_usage'; end if;

  ok := false;
  begin
    update public.ai_assist_usage set used = 0;
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (quota): client updated ai_assist_usage'; end if;

  ok := false;
  begin
    delete from public.ai_assist_usage;
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (quota): client deleted from ai_assist_usage'; end if;
end
$$;
reset role;

set local request.jwt.claims = :'c2_claims';
set local role authenticated;
do $$
begin
  if public.consume_ai_quota() is distinct from true then
    raise exception 'FAIL (quota): c2 is affected by c1''s exhausted quota';
  end if;
end
$$;
reset role;

do $$
declare _today date := (now() at time zone 'utc')::date;
begin
  if (select used from public.ai_assist_usage
      where user_id = '11111111-1111-1111-1111-111111111111' and day = _today) is distinct from 20
     or (select used from public.ai_assist_usage
         where user_id = '22222222-2222-2222-2222-222222222222' and day = _today) is distinct from 1
     or (select count(*) from public.ai_assist_usage) <> 3 then
    raise exception 'FAIL (quota): stored usage is wrong';
  end if;
  raise notice 'PASS (quota) 20 per user per UTC day, 21st refused, anonymous/anon refused, table closed to clients';
end
$$;

do $$ begin raise notice 'ALL RLS CHECKS PASSED'; end $$;

rollback;
