# Supabase migrations and security tests

## Status — read this first

- **Nothing in this folder has been applied to the live project** (`Ghyari app`, ref `fqgwvsoppcduhtpojqgt`). Applying a migration to live needs the owner's explicit approval.
- **The security tests ran on a local Postgres 16 with Supabase stubs, not on real Supabase.** The stubs (`tests/local_supabase_stubs.sql`) only imitate roles, `auth.uid()`/`auth.jwt()`, the `storage` tables and Supabase's default grants.
- **Before going live, re-run `tests/request_first_rls.sql` on a Supabase development branch** with the migrations applied, then review the result with the owner.

## Migrations

| File | What it does |
|---|---|
| `20261129090000_ghayari_supplier_marketplace.sql` | Supplier applications, commission ledger, request grants |
| `20261129100000_ghayari_fk_performance_indexes.sql` | Foreign-key indexes |
| `20261221100000_ghayari_request_first.sql` | Request-first marketplace: `customer_vehicles`, `part_request_attachments`, `part_request_replies`, `requests.vehicle_id`, widened request status check, `is_approved_supplier()`, view `supplier_open_requests`, RPCs `choose_reply` and `request_contact`, private bucket `part-request-photos` |

The request-first migration is additive and safe to run twice. It starts with a
baseline `create table if not exists public.marketplace_part_requests` that copies
the live table (columns, checks, indexes, RLS, policies); on live it changes nothing.
The only existing object it replaces is the status check on
`marketplace_part_requests`, widened to: `open`, `in_progress`, `fulfilled`,
`closed`, `offers_received`, `supplier_chosen`, `cancelled`.

Note: `marketplace_part_requests` was created on live outside the repo, and the
older `20261129090000` migration grants on it. On a brand-new database (such as a
dev branch made only from these files) that older migration fails unless the
baseline section is applied first; `tests/run-local.sh` does this.

## Running the security tests locally

Needs Postgres 16 binaries in `/usr/lib/postgresql/16/bin` and a `postgres` OS user.
Run as root or as `postgres`:

```bash
supabase/tests/run-local.sh
```

The script creates a throwaway cluster in `/tmp` (unix socket only, port 54329),
loads the stubs, the live baseline, every migration in order, applies the
request-first migration a second time (idempotency check), runs
`tests/request_first_rls.sql`, prints every check, and always stops and deletes
the cluster. It never connects to Supabase. Success ends with
`ALL RLS CHECKS PASSED` and `RESULT: PASS`.

## Running the tests on a Supabase development branch

1. Create a dev branch (costs money; owner approval needed) and apply the migrations.
2. Open the SQL editor (it runs as `postgres`) and run `tests/request_first_rls.sql`
   without the psql `\set` lines, or with `psql` against the branch's connection string.
3. The script ends with `rollback`, so it leaves no data behind.

What is covered: anonymous and anonymous-claim users cannot create requests,
cars, photos or replies; customers see only their own requests and the replies on
them; pending and rejected suppliers see nothing; suppliers cannot read each
other's replies or reach `contact_phone` (no column in the view, no rows in the
table, `request_contact` returns it only to the chosen supplier); one reply per
supplier per request; only the request owner can call `choose_reply`, and a second
choice is refused; photo storage policies for owner, other customer and suppliers.

What the local stubs cannot check: the Storage API's 5 MB and image-type limits
(enforced by Supabase Storage from the bucket settings, not by SQL), PostgREST
behaviour, and real Supabase role and grant details.
