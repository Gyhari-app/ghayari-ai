# Supabase migrations and security tests

## Status — read this first

- **All six migrations are applied to the live project** (`Ghyari app`, ref `fqgwvsoppcduhtpojqgt`), with the owner's approval. Any further change needs a new migration and explicit approval.
- **Keep `security_invoker = false` on `supplier_open_requests` and `supplier_won_requests`.** Supabase's "Security Definer View" advice suggests turning it on; doing so hides every request from suppliers. The views check `is_approved_supplier()` themselves and never expose the phone.
- **The security tests ran on a local Postgres 16 with Supabase stubs, not on real Supabase.** The stubs (`tests/local_supabase_stubs.sql`) only imitate roles, `auth.uid()`/`auth.jwt()`, the `storage` tables and Supabase's default grants.
- **Before going live, re-run `tests/request_first_rls.sql` on a Supabase development branch** with the migrations applied, then review the result with the owner.

## Migrations

| File | What it does |
|---|---|
| `20261129080000_ghayari_catalog_foundation.sql` | Catalog tables, `marketplace_part_requests`, RLS. Already live; must not be re-applied to live, because it resets grants and policies on these tables |
| `20261129085000_ghayari_catalog_category_taxonomy.sql` | Ten part categories (no products or prices). Already live |
| `20261129090000_ghayari_supplier_marketplace.sql` | Supplier applications, commission ledger, request grants |
| `20261129100000_ghayari_fk_performance_indexes.sql` | Foreign-key indexes |
| `20261221100000_ghayari_request_first.sql` | Request-first marketplace: `customer_vehicles`, `part_request_attachments`, `part_request_replies`, `requests.vehicle_id`, widened request status check, `is_approved_supplier()`, views `supplier_open_requests` and `supplier_won_requests`, RPCs `choose_reply` and `request_contact`, private bucket `part-request-photos`, table `ai_assist_usage` and RPC `consume_ai_quota` |

The request-first migration is additive and safe to run twice. It starts with a
baseline `create table if not exists public.marketplace_part_requests` with the
live columns, defaults, checks and indexes, and enables RLS. It does **not** copy
the live policies: it creates three equivalent policies (owner read, owner insert,
admin update) **only when the table has no policies at all**, so on live (which
has its own three) the block is skipped and nothing changes.
The only existing object it replaces is the status check on
`marketplace_part_requests`, widened to: `open`, `in_progress`, `fulfilled`,
`closed`, `offers_received`, `supplier_chosen`, `cancelled`.

Replies are immutable once sent: suppliers can only withdraw (`sent` ->
`withdrawn`), enforced by the column grant (status only), the update policy and a
trigger; `choose_reply` locks the request and reply rows and accepts only a `sent`
reply on an `open`/`offers_received` request. Withdrawing the last `sent` reply
returns the request from `offers_received` to `open` (trigger).

Revoked suppliers: approval is checked at use time, not only when replying. A
supplier whose `supplier_applications` row is no longer `approved` cannot be
chosen (`choose_reply` raises `P0002`), gets `null` from `request_contact`, sees
neither view, and the customer no longer sees that supplier's replies (the reply
read policy uses the definer helper `is_supplier_approved(uuid)`, because
customers cannot read `supplier_applications`).

AI assist quota: `consume_ai_quota()` returns `true` and counts one use while a
signed-in, non-anonymous caller is under 20 for the current UTC day, and `false`
otherwise. Counts live in `ai_assist_usage` (RLS on, no client grants, no
policies), so clients can neither read nor reset them.

The migration sets `lock_timeout = '5s'` for its session and resets it at the
end, so a live apply fails fast instead of queueing behind (and blocking) traffic
on `marketplace_part_requests`; if it times out, re-run it at a quieter moment.

After a choice, the chosen supplier sees the request (without the phone) and its
photos through the view `supplier_won_requests` (includes `reply_id`); the phone
still comes only from `request_contact`. Other suppliers lose access once the
request is no longer open.

Note: the catalog foundation migration creates `marketplace_part_requests`, so a
brand-new database can be built from these files alone, in order.

## Running the security tests locally

Needs Postgres 16 binaries in `/usr/lib/postgresql/16/bin` and a `postgres` OS user.
Run as root or as `postgres`:

```bash
supabase/tests/run-local.sh
```

The script creates a throwaway cluster in `/tmp` (unix socket only, port 54329),
loads the stubs and every migration in order, applies the catalog, request-first
and later migrations a second time (idempotency check), runs
`tests/request_first_rls.sql`, prints every check, and always stops and deletes
the cluster. It never connects to Supabase. Success ends with
`ALL RLS CHECKS PASSED` and `RESULT: PASS`.

## Checklist before going live (verify on a dev branch)

Ticked items were read directly from the live database on 2026-12-22 (read-only).
On the same day every function, view and policy defined by these files matched live.

- [ ] Run `tests/request_first_rls.sql` on the dev branch; it must end with `ALL RLS CHECKS PASSED`.
- [x] List existing policies on `storage.objects` (`select * from pg_policies where schemaname='storage'`).
      Any broad permissive SELECT/INSERT/UPDATE policy not filtered by `bucket_id` would OR with ours and
      could expose `part-request-photos`.
- [x] Check the owner of `public.marketplace_part_requests` (created outside the repo) and that the owner
      of `supplier_open_requests` and of the security-definer functions (`postgres`) owns the tables or has
      BYPASSRLS. Otherwise the view and RPCs return no rows (a functional failure, not a leak).
- [x] Confirm the live status check on `marketplace_part_requests` was replaced by the seven-value one and
      existing rows are still valid.
- [x] Confirm bucket `part-request-photos` settings (private, 5 MB, jpeg/png/webp) in the dashboard.

## Running the tests on a Supabase development branch

1. Create a dev branch (costs money; owner approval needed) and apply the migrations.
2. Run `tests/request_first_rls.sql` with `psql` against the branch's connection string
   (as `postgres`), e.g. `psql "$BRANCH_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/request_first_rls.sql`.
   The dashboard SQL editor cannot run it: the script uses psql meta-commands
   (`\set`, `\gset`) and psql variables (`:'c1_claims'` and others) in almost
   every check, and these are not understood outside `psql`.
3. The script ends with `rollback`, so it leaves no data behind.

What is covered: anonymous and anonymous-claim users cannot create requests,
cars, photos or replies; customers see only their own requests and the replies on
them; pending and rejected suppliers see nothing; suppliers cannot read each
other's replies or reach `contact_phone` (no column in the view, no rows in the
table, `request_contact` returns it only to the chosen supplier); one reply per
supplier per request; only the request owner can call `choose_reply`, and a second
choice is refused; a withdrawn reply cannot be chosen; photo storage policies for
owner (insert, read, rename within own request, delete), other customer and
suppliers (open requests; after a choice only the chosen supplier, via
`supplier_won_requests`). A supplier revoked after replying (and after being chosen)
gets no phone and no requests, its replies are hidden from the customer and
cannot be chosen. Withdrawing the last `sent` reply reopens the request;
withdrawing one of several does not. AI quota: 20 calls succeed and the 21st is
refused, yesterday's use does not count, anonymous sessions get `false`, the
`anon` role cannot execute the RPC, clients cannot read or write
`ai_assist_usage`, and one user's quota does not affect another's.

What the local stubs cannot check: the Storage API's 5 MB and image-type limits
(enforced by Supabase Storage from the bucket settings, not by SQL), PostgREST
behaviour, and real Supabase role and grant details.
