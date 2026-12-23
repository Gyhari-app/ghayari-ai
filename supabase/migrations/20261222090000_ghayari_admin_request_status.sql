-- GHAYARI: let an admin finish or cancel a part request.
--
-- Additive and idempotent. No table is created, altered or dropped. It adds one
-- function and replaces request_contact() so that a cancelled request releases
-- no phone number. authenticated still has no UPDATE grant on the requests
-- table: the only write path is the function below.
--
-- Rollback: drop function public.admin_set_request_status(uuid, text); and
-- re-run section 9 of 20261221100000_ghayari_request_first.sql.

set lock_timeout = '5s';

create or replace function public.admin_set_request_status(p_request_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _current text;
begin
  if (select auth.uid()) is null
     or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
     or coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '') <> 'admin' then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_status is null or p_status not in ('fulfilled','cancelled') then
    raise exception 'unsupported status' using errcode = '22023';
  end if;

  -- Same lock as choose_reply(), so a choice cannot race a cancellation.
  select r.status into _current
  from public.marketplace_part_requests r
  where r.id = p_request_id
  for update;

  if not found then
    raise exception 'request not found' using errcode = 'P0002';
  end if;

  if (p_status = 'fulfilled' and _current not in ('supplier_chosen','in_progress'))
     or (p_status = 'cancelled' and _current not in ('open','offers_received','supplier_chosen','in_progress')) then
    raise exception 'request status cannot change from % to %', _current, p_status
      using errcode = '55000';
  end if;

  -- Offers still waiting on a cancelled request will never be chosen.
  if p_status = 'cancelled' then
    update public.part_request_replies
    set status = 'declined'
    where request_id = p_request_id and status = 'sent';
  end if;

  update public.marketplace_part_requests
  set status = p_status
  where id = p_request_id;
end
$$;

revoke all on function public.admin_set_request_status(uuid, text) from public, anon;
grant execute on function public.admin_set_request_status(uuid, text) to authenticated;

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
    and r.status <> 'cancelled'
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

reset lock_timeout;
