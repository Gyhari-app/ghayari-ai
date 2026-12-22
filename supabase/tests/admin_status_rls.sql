-- Tests for admin_set_request_status() and the cancelled-request phone rule.
-- One transaction, ends with ROLLBACK. Run via run-local.sh.
\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

begin;

\set c1_claims '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","is_anonymous":false}'
\set sa_claims '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated","is_anonymous":false}'
\set sb_claims '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated","is_anonymous":false}'
\set ad_claims '{"sub":"eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee","role":"authenticated","is_anonymous":false,"app_metadata":{"role":"admin"}}'
\set ad_anon_claims '{"sub":"eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee","role":"authenticated","is_anonymous":true,"app_metadata":{"role":"admin"}}'

insert into auth.users (id, email, is_anonymous) values
  ('11111111-1111-1111-1111-111111111111', 'c1@test.local', false),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'sa@test.local', false),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'sb@test.local', false),
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'ad@test.local', false);

insert into public.supplier_applications
  (user_id, business_name, contact_name, email, phone, emirate, status) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Supplier A', 'A', 'sa@test.local', '0500000001', 'dubai', 'approved'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Supplier B', 'B', 'sb@test.local', '0500000002', 'dubai', 'approved');

insert into public.marketplace_part_requests
  (id, customer_id, part_name, vehicle_make, vehicle_model, contact_phone, status) values
  ('30000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Brake pads', 'Kia', 'Rio', '+971500000111', 'open'),
  ('30000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Air filter', 'Kia', 'Rio', '+971500000111', 'open'),
  ('30000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Old one', 'Kia', 'Rio', '+971500000111', 'closed');

-- r1 gets a chosen reply (sa) and a declined one; r2 keeps a pending reply.
insert into public.part_request_replies (id, request_id, supplier_user_id, price) values
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 100),
  ('40000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 50);

set local request.jwt.claims = :'c1_claims';
set local role authenticated;
do $$ begin perform public.choose_reply('40000000-0000-0000-0000-000000000001'); end $$;
reset role;

-- (1) only a real admin may call it ----------------------------------------------
do $$
begin
  if has_function_privilege('anon', 'public.admin_set_request_status(uuid,text)', 'execute') then
    raise exception 'FAIL (1): anon can execute admin_set_request_status';
  end if;
  if has_table_privilege('authenticated', 'public.marketplace_part_requests', 'update') then
    raise exception 'FAIL (1): authenticated gained UPDATE on requests';
  end if;
end
$$;

set local request.jwt.claims = :'c1_claims';
set local role authenticated;
do $$
declare ok boolean := false;
begin
  begin
    perform public.admin_set_request_status('30000000-0000-0000-0000-000000000002', 'cancelled');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (1): a customer changed a status'; end if;
end
$$;
reset role;

set local request.jwt.claims = :'ad_anon_claims';
set local role authenticated;
do $$
declare ok boolean := false;
begin
  begin
    perform public.admin_set_request_status('30000000-0000-0000-0000-000000000002', 'cancelled');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL (1): an anonymous session changed a status'; end if;
  raise notice 'PASS (1) only a non-anonymous admin may change a status';
end
$$;
reset role;

-- (2) allowed and refused transitions --------------------------------------------
set local request.jwt.claims = :'ad_claims';
set local role authenticated;
do $$
declare
  _case record;
  ok boolean;
begin
  for _case in
    select * from (values
      ('30000000-0000-0000-0000-000000000002'::uuid, 'fulfilled', '55000'),
      ('30000000-0000-0000-0000-000000000002'::uuid, 'open',      '22023'),
      ('30000000-0000-0000-0000-000000000003'::uuid, 'cancelled', '55000'),
      ('30000000-0000-0000-0000-0000000000ff'::uuid, 'cancelled', 'P0002')
    ) as t(id, status, code)
  loop
    ok := false;
    begin
      perform public.admin_set_request_status(_case.id, _case.status);
    exception when others then ok := (sqlstate = _case.code);
    end;
    if not ok then raise exception 'FAIL (2): % -> % was not refused with %', _case.id, _case.status, _case.code; end if;
  end loop;

  perform public.admin_set_request_status('30000000-0000-0000-0000-000000000001', 'fulfilled');
  perform public.admin_set_request_status('30000000-0000-0000-0000-000000000002', 'cancelled');

  if (select status from public.marketplace_part_requests where id = '30000000-0000-0000-0000-000000000001') <> 'fulfilled' then
    raise exception 'FAIL (2): r1 not fulfilled';
  end if;
  if (select status from public.marketplace_part_requests where id = '30000000-0000-0000-0000-000000000002') <> 'cancelled' then
    raise exception 'FAIL (2): r2 not cancelled';
  end if;
  if (select status from public.part_request_replies where id = '40000000-0000-0000-0000-000000000002') <> 'declined' then
    raise exception 'FAIL (2): pending reply on a cancelled request was not declined';
  end if;
  if (select status from public.part_request_replies where id = '40000000-0000-0000-0000-000000000001') <> 'chosen' then
    raise exception 'FAIL (2): chosen reply changed when fulfilled';
  end if;

  ok := false;
  begin
    perform public.admin_set_request_status('30000000-0000-0000-0000-000000000001', 'cancelled');
  exception when others then ok := (sqlstate = '55000');
  end;
  if not ok then raise exception 'FAIL (2): a fulfilled request was cancelled'; end if;
  raise notice 'PASS (2) transitions: fulfil only a chosen request, cancel only unfinished ones, final states stay';
end
$$;
reset role;

-- (3) a cancelled request releases no phone --------------------------------------
set local request.jwt.claims = :'sa_claims';
set local role authenticated;
do $$
begin
  if public.request_contact('30000000-0000-0000-0000-000000000001') is null then
    raise exception 'FAIL (3): chosen supplier lost the phone on a fulfilled request';
  end if;
end
$$;
reset role;

update public.marketplace_part_requests set status = 'cancelled'
where id = '30000000-0000-0000-0000-000000000001';

set local request.jwt.claims = :'sa_claims';
set local role authenticated;
do $$
begin
  if public.request_contact('30000000-0000-0000-0000-000000000001') is not null then
    raise exception 'FAIL (3): phone released for a cancelled request';
  end if;
  raise notice 'PASS (3) no phone for a cancelled request';
  raise notice 'ALL ADMIN STATUS CHECKS PASSED';
end
$$;
reset role;

rollback;
