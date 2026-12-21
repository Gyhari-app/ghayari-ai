# Handoff: request-first marketplace (SDD run, paused after Task 2)

Written 2026-12-21 so a fresh session can resume. The SDD ledger lives in a git-ignored folder and is lost with the container, so it is copied below.

## How to resume
1. `git fetch && git checkout feat/request-first-marketplace` (branch is pushed; HEAD is the Task 2 commit or later).
2. Read: spec `docs/superpowers/specs/2026-12-21-request-first-marketplace-design.md`, plan `docs/superpowers/plans/2026-12-21-request-first-marketplace.md`, and this file. The plan's Tasks 3-7 are still to do; the rulings below override the plan where they differ.
3. Use the superpowers:subagent-driven-development skill (owner chose "multiple agents with review"): fresh implementer per task, then a task reviewer, then a final whole-branch review. Recreate the ledger with the copy below.
4. Env for builds: NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=test-anon-key-for-build-only NEXT_TELEMETRY_DISABLED=1. Use npm 11 (`npx npm@11`) for installs: npm 10 drops `libc` fields from package-lock.json.
5. Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: <current session url>`.

## Hard stops (owner approval required)
- Applying any migration to the live Supabase project `Ghyari app` (ref fqgwvsoppcduhtpojqgt). Do NOT apply in this run. Do not touch project `ghayari-platform` or the unrelated public bucket `g1`.
- Creating a Supabase development branch (cost). Use a LOCAL Postgres 16 instead (see rulings).
- Merging or opening the final PR: ask the owner. Payments/commissions are out of scope.

## Status
- Task 1 done: vitest 5.1.2 pinned, `npm test`, CI step (commit 33e21e9).
- Task 2 done: `src/lib/requests.ts` + tests, 22 passing (commit 8d33fc6). Review approved; minor items parked (below).
- Tasks 3-7 not started. Also open: PR #10 (brand/SEO) is still open; `src/app/robots.ts` does not exist on this branch (it is on feat/brand-seo).

## Next: Task 3 (migration + security tests) — notes for the implementer
- Local test DB: Postgres 16 is installed (`/usr/lib/postgresql/16/bin`, user `postgres`; `initdb` as the postgres user, unix socket, throwaway data dir under /tmp). Create minimal Supabase stubs: roles anon/authenticated/service_role, schema `auth` with `auth.users(id uuid pk)`, `auth.uid()` and `auth.jwt()` reading `current_setting('request.jwt.claims', true)::jsonb`, schema `storage` with `buckets` and `objects` (name, bucket_id, owner). Impersonate with `set local role authenticated; set local request.jwt.claims = '{...}'`. Load the repo's existing migrations first, plus a baseline `marketplace_part_requests` matching `live-schema-facts` below.
- The existing migration file does not create `marketplace_part_requests` (it exists only live). Add an idempotent baseline `create table if not exists` that is a no-op on live.
- Tell the owner the tests ran on local stubs, not real Supabase, and should be re-run on a dev branch before going live.

## Rulings (override the plan)
- RequestStatus has seven values: open, in_progress, fulfilled, closed (legacy, live) plus offers_received, supplier_chosen, cancelled. Migration drops and re-adds ONLY the status check on marketplace_part_requests to allow all seven.
- Reply availability uses the live catalog_supplier_offers values: in_stock, low_stock, out_of_stock, on_request, unknown (Arabic labels in requests.ts).
- Supplier = auth user with an `approved` row in `supplier_applications`; admin = app_metadata.role 'admin'. `contact_phone` goes only to the supplier the customer chose (view `supplier_open_requests` without the phone; RPC `request_contact`; RPC `choose_reply`). Customers see suppliers as "مورد معتمد" (cannot read supplier_applications).
- One implementation branch, tasks stacked, one PR at the end (ask owner first).
- Task 4: robots.ts edit only if the file exists, else note a follow-up after PR #10 merges.
- Notifications (spec step 4) are a separate brainstorm/plan.

## Live schema facts (read-only, 2026-12-21)
marketplace_part_requests columns/defaults: id uuid pk default gen_random_uuid(); customer_id uuid NOT NULL fk auth.users(id) ON DELETE CASCADE; part_name text NOT NULL; vehicle_make text NOT NULL; vehicle_model text NOT NULL; vehicle_year int NULL; contact_phone text NOT NULL; service_area text NOT NULL default 'abu_dhabi'; fulfillment_type text NOT NULL default 'delivery'; notes text NULL; status text NOT NULL default 'open'; created_at timestamptz NOT NULL default now().
Checks (verbatim):
- contact_phone: length(trim(contact_phone)) between 7 and 32
- fulfillment_type in ('delivery','pickup')
- notes null or length(notes) <= 2000
- part_name: length(trim(part_name)) between 2 and 200
- status in ('open','in_progress','fulfilled','closed')   <-- DIFFERS from spec's five values
- vehicle_make / vehicle_model: length(trim(..)) between 1 and 80
- vehicle_year null or between 1950 and 2100
Indexes: marketplace_part_requests_customer_idx (customer_id, created_at desc); marketplace_part_requests_status_idx (status, created_at desc).
RLS enabled. Grants: authenticated has INSERT, SELECT only (no UPDATE/DELETE). Policies: owner_read (select: customer_id = auth.uid() OR app_metadata.role='admin'); owner_insert (insert check: customer_id = auth.uid() AND NOT is_anonymous AND status='open'); admin_update (update using/check app_metadata.role='admin').
catalog_supplier_offers.availability_status check: in ('in_stock','low_stock','out_of_stock','on_request','unknown'); currency_code = 'AED'; price null or >= 0; lead_time_hours null or >= 0.
supplier_applications: unique index per user_id; status in ('pending','under_review','approved','rejected'); policies: read own or admin, insert own (status pending, non-anon), admin update.
storage.buckets already has one public bucket "g1" (unrelated; do not touch).

## SDD ledger copy
# SDD ledger — plan: docs/superpowers/plans/2026-12-21-request-first-marketplace.md

Branch: feat/request-first-marketplace (from docs/request-first-design @ d84a802). Spec: docs/superpowers/specs/2026-12-21-request-first-marketplace-design.md

## Pre-flight table
| Pair / task | Produces vs consumes | Finding |
|---|---|---|
| T1 -> all | `npm test`, vitest alias `@` | consistent |
| T2 -> T4,T5,T6 | requests.ts exports (status labels, priceLabel, fitmentLabel, validateReply, validatePhoto) | T4/T5/T6 consume exactly these names; consistent |
| T3 -> T4,T5,T6 | tables, view supplier_open_requests, choose_reply, request_contact, bucket | names consistent. FINDING A: T3 says run RLS tests on a Supabase dev branch, which costs money / is an external side effect. FINDING B: customers cannot read supplier names (T6) - already decided in plan. FINDING C: T3 must widen status check on live table but T3 step 0 reads live constraints first - ok. |
| T5 modifies marketplace-app.tsx | existing dialog uses state `request` (make/model/year/part/phone/notes) and inserts directly | T5 replaces body with RequestForm; ok |
| T4 modifies robots.ts | robots.ts lives on feat/brand-seo (PR #10), not on this branch | FINDING D: file may not exist on this branch's base |
| T7 | PR per task branch | FINDING E: tasks are stacked on shared interfaces |

## Rulings
- Ruling: run the SQL security tests on a LOCAL Postgres 16 in the sandbox with minimal Supabase stubs (auth schema, auth.uid/jwt, roles anon/authenticated, storage.objects/buckets) instead of a Supabase dev branch — avoids cost and any contact with live data — cost if wrong: stubs may differ from real Supabase; owner should re-run the script on a dev branch before applying live.
- Ruling: no migration is applied to live project fqgwvsoppcduhtpojqgt by this run; Task 7 live-apply stays a stop for owner approval.
- Ruling: one implementation branch with one commit group per task (stacked), and one PR at the end rather than one per task — tasks share interfaces and cannot merge independently — cost if wrong: larger PR to review.
- Ruling: Task 4's robots.ts edit applies only if the file exists on this branch; otherwise skip and note it for after PR #10 merges — cost: one-line follow-up.
- Ruling: Task 3 Step 0 live read is read-only SQL via the Supabase tool by the controller (subagents have no live access); controller writes result to a file for the implementer.

## Task log
- Ruling: live `marketplace_part_requests.status` check is ('open','in_progress','fulfilled','closed'), not the spec's five. Migration drops and re-adds ONLY that check constraint to allow the union: open, in_progress, fulfilled, closed, offers_received, supplier_chosen, cancelled. Existing rows (0) stay valid; no table touched otherwise. TS `RequestStatus` = those seven values, with Arabic labels for legacy in_progress ("قيد المعالجة") and closed ("مغلق") — spec says to keep legacy values valid; cost if wrong: owner may prefer migrating legacy values later.
- Ruling: `part_request_replies.availability_status` and TS `Availability` use the LIVE values of catalog_supplier_offers (in_stock, low_stock, out_of_stock, on_request, unknown), not the plan's in_stock/on_order/unavailable — consistency with the existing offers layer; cost if wrong: relabel later.
- Ruling: customer-facing availability labels in Arabic: in_stock "متوفر", low_stock "كمية محدودة", out_of_stock "غير متوفر", on_request "حسب الطلب", unknown "غير محدد".
- Live facts file: live-schema-facts.md in workspace (feed to Task 3).
Task 1: complete (commits d84a802..33e21e9, review clean). Parked minors: vitest.config.ts uses __dirname (fragile if package becomes ESM); include pattern excludes .test.tsx (widen if T5/T6 add TSX tests). Lock: postcss 8.5.33->8.5.35 and source-map-js bumps are forced by vite; accepted.
Task 2: complete (commits 33e21e9..8d33fc6, review clean). Parked minors (fix in one cheap wave before final review, all in src/lib/requests.ts): (1) validateReply "-0" yields -0 -> normalize with +0; (2) priceLabel(NaN/undefined) and null currency not defensive -> treat non-finite as null label, default currency when null; (3) huge digit strings: misleading error, no upper bound, lead time lacks isSafeInteger; (4) wording "أدخل رقماً صحيحاً" -> "رقماً صالحاً"; (5) validatePhoto accepts size 0/negative/NaN -> reject !(size>0); (6) strip bidi marks U+200E/F; (7) add tests for these; (8) optional named result types. Item 4 is Review Focus #4/#5.
