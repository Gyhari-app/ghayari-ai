# Request-first marketplace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A customer sends a part request for a saved car (photo + text); approved suppliers reply with offers; the customer picks one and follows a status timeline.

**Architecture:** Additive Supabase migrations (new tables, a supplier-safe view, two RPCs) plus Next.js App Router pages/components that follow the existing `src/components/garage/*` client-component style with `createClient()` from `@/lib/supabase/client`. Pure logic lives in `src/lib/requests.ts` and is unit-tested; security is tested with SQL scripts that impersonate roles.

**Tech Stack:** Next.js 16.4.6, React 19, TypeScript 6, Supabase (project `Ghyari app`, ref `fqgwvsoppcduhtpojqgt`), SWR, vitest (added in Task 1).

**Spec:** `docs/superpowers/specs/2026-12-21-request-first-marketplace-design.md`

## Global Constraints
- Additive migrations only; never drop, truncate, rename or recreate existing tables (AGENTS.md).
- No migration is applied to the live project without the owner's explicit approval; apply first to a Supabase development branch.
- No service-role keys or secrets in client code.
- Arabic RTL, 44px minimum touch targets, mobile-first; copy in Arabic.
- Never show a price, stock, delivery promise or rating that a real supplier did not supply; default fitment label is "غير مؤكدة".
- `contact_phone` is released only to the supplier the customer chose.
- No payments, payouts or commission logic. No voice notes in v1 (photos only).
- Supplier = auth user with an `approved` row in `supplier_applications` (there is no supplier JWT role); admin = `app_metadata.role = 'admin'`.
- Before every PR: `npm run lint && npm run typecheck && npm run build && npm test` pass.

## Review Focus
1. Anonymous or unauthenticated user submits a request or reply — must be rejected (Task 3 SQL test, Task 5 UI message).
2. Supplier whose application is `pending`/`rejected` reads requests or replies — must see nothing (Task 3).
3. Supplier A reads supplier B's reply, or any supplier reads `contact_phone` before being chosen — must be impossible (Task 3).
4. Reply with no price — shows "السعر عند التواصل", never 0 or blank (Task 2 test).
5. Photo upload that is not an image or is over 5 MB, or a second reply from the same supplier — rejected with a clear Arabic message (Tasks 3 and 6).

---

### Task 1: Test tooling
**Files:** Modify `package.json`, `.github/workflows/ghayari-ci.yml`; Create `vitest.config.ts`.
**Interfaces:** Produces: `npm test` (vitest run, exit 1 on failure); tests live in `src/**/*.test.ts`, alias `@` → `src`.
- [ ] Add devDependency `vitest` (exact version, matching the repo's pinning style) and script `"test": "vitest run"`.
- [ ] Create `vitest.config.ts` with `resolve.alias["@"] = ./src` and `environment: "node"`.
- [ ] Add a CI step `npm test` after Typecheck, before Production build.
- [ ] Verify: `npm test` with a throwaway passing test prints 1 passed; delete the throwaway. Commit.

### Task 2: Pure request logic (`src/lib/requests.ts`)
**Files:** Create `src/lib/requests.ts`, `src/lib/requests.test.ts`.
**Interfaces:** Produces:
```ts
export type RequestStatus = "open" | "offers_received" | "supplier_chosen" | "fulfilled" | "cancelled";
export type Availability = "in_stock" | "on_order" | "unavailable";
export const requestStatusLabel: Record<RequestStatus, string>;      // Arabic labels
export function nextStatusOnReply(current: RequestStatus): RequestStatus; // open -> offers_received, others unchanged
export function priceLabel(price: number | null, currency?: string): string; // null -> "السعر عند التواصل"
export function fitmentLabel(verifiedSource: string | null): string;  // null -> "غير مؤكدة"
export function validateReply(input: { price: string; leadTimeHours: string; note: string }):
  { ok: true; value: { price: number | null; leadTimeHours: number | null; note: string } } | { ok: false; error: string };
export function validatePhoto(file: { type: string; size: number }): { ok: true } | { ok: false; error: string };
```
- [ ] Write failing tests: `priceLabel(null)` equals "السعر عند التواصل"; `priceLabel(0)` is not that string; `fitmentLabel(null)` equals "غير مؤكدة"; `validateReply({price:"-5",...}).ok === false`; `validateReply({price:"",leadTimeHours:"",note:""})` is ok with `price: null`; Arabic-Indic digits ("٢٥٠") parse to 250; `validatePhoto({type:"application/pdf",size:1})` and `{type:"image/png",size:5*1024*1024+1}` fail; `{type:"image/webp",size:1000}` passes; `nextStatusOnReply("fulfilled") === "fulfilled"`.
- [ ] Run `npx vitest run src/lib/requests.test.ts` → FAIL (module missing). Implement; run → PASS. Commit.

### Task 3: Database migration + security tests
**Files:** Create `supabase/migrations/20261221100000_ghayari_request_first.sql`, `supabase/tests/request_first_rls.sql`, `supabase/README.md` (how to run tests).
**Interfaces:** Produces (names are fixed; later tasks rely on them):
- Tables `customer_vehicles(id, owner_id, make, model, year, vin, created_at)`, `part_request_attachments(id, request_id, owner_id, storage_path, kind check ('photo'), created_at)`, `part_request_replies(id, request_id, supplier_user_id, price numeric(12,2) null check >= 0, currency_code default 'AED' check = 'AED', availability_status, lead_time_hours, note, status check in ('sent','chosen','declined','withdrawn'), created_at, updated_at, unique(request_id, supplier_user_id))`. All RLS on, anon revoked.
- `marketplace_part_requests` gains nullable `vehicle_id uuid references customer_vehicles(id)`; its `status` check is widened to the five `RequestStatus` values.
- `public.is_approved_supplier() returns boolean` (security definer, stable, `search_path = ''`).
- View `public.supplier_open_requests` (id, part_name, vehicle_make, vehicle_model, vehicle_year, service_area, fulfillment_type, notes, status, created_at; **no contact_phone**), readable only when `is_approved_supplier()`, rows where status in ('open','offers_received').
- RPC `public.choose_reply(p_reply_id uuid) returns void` (customer owning the request only; sets reply `chosen`, other replies `declined`, request `supplier_chosen`).
- RPC `public.request_contact(p_request_id uuid) returns text` (returns `contact_phone` only to the supplier whose reply is `chosen`; otherwise null).
- Private storage bucket `part-request-photos` (5 MB, jpeg/png/webp), path `{customer_id}/{request_id}/{uuid}.{ext}`; owner full access; approved suppliers read objects of open requests.
- [ ] Step 0 (read-only, project `fqgwvsoppcduhtpojqgt`): query live constraints/indexes/defaults of `marketplace_part_requests` and `catalog_supplier_offers.availability_status`; copy them verbatim. Add a baseline `create table if not exists` for `marketplace_part_requests` that is a no-op on live.
- [ ] Write `request_first_rls.sql`: a transaction that creates fixtures (customer, customer 2, approved supplier A and B, pending supplier, admin) and, using `set local role authenticated` + `set local request.jwt.claims`, asserts with `raise exception` on failure: (a) anonymous insert of request fails; (b) customer reads only own requests; (c) pending supplier sees 0 rows in `supplier_open_requests`; (d) approved supplier sees open requests and the view has no phone column; (e) supplier A cannot select supplier B's reply; (f) customer sees all replies on own request only; (g) second reply by same supplier fails (unique); (h) `request_contact` is null before `choose_reply`, equals the phone after for the chosen supplier and null for the other; (i) `choose_reply` by another customer fails. Ends with `rollback`.
- [ ] Run the tests against a Supabase **development branch** only (ask the owner to approve branch creation); expected: all assertions pass, output `ALL RLS CHECKS PASSED` via `raise notice`. Do not apply to live. Commit.

### Task 4: Supplier inbox and reply
**Files:** Create `src/app/supplier/requests/page.tsx`, `src/components/garage/supplier-inbox.tsx`; Modify `src/app/robots.ts` (disallow `/supplier`).
**Interfaces:** Consumes: `supplier_open_requests`, `part_request_replies`, `validateReply`, `priceLabel`, `requestStatusLabel`. Produces: `export function SupplierInbox(): JSX.Element`.
- [ ] Page states (decided here): signed-out shows "سجّل الدخول أولاً"; signed-in but not approved shows "حسابك غير معتمد كمورد بعد" with a link to `/suppliers`; approved shows the inbox. The approved check reads `supplier_applications` (own row, status `approved`).
- [ ] Implement `SupplierInbox`: SWR load of the view; per-request reply form (price, availability select, lead time, note) using `validateReply`; insert into `part_request_replies`; on unique violation (`23505`) show "سبق أن أرسلت عرضاً لهذا الطلب".
- [ ] Verify with lint/typecheck/build and a manual check against the dev branch with approved and pending test suppliers. Commit.

### Task 5: Customer car and request
**Files:** Create `src/components/garage/my-car.tsx`, `src/components/garage/request-form.tsx`; Modify `src/components/garage/marketplace-app.tsx` (replace the inline request dialog body with `RequestForm`; keep the dialog shell and entry point).
**Interfaces:** Consumes: `customer_vehicles`, `part_request_attachments`, `validatePhoto`. Produces: `export function RequestForm(props: { onSent: (requestId: string) => void }): JSX.Element`; `export function MyCar(props: { onSelect: (vehicleId: string) => void }): JSX.Element`.
- [ ] Home entry point copy: "ايش تحتاج لسيارتك؟". Returning user with a saved car sees the car preselected and only needs part + optional photo + phone.
- [ ] Insert request with `status: "open"`, `vehicle_id`, and vehicle make/model/year copied from the car (existing columns stay required). Upload photo to `part-request-photos/{uid}/{requestId}/{uuid}.{ext}` after `validatePhoto`; show the Arabic error on rejection and keep the request.
- [ ] Verify: lint/typecheck/build; manual run on the dev branch as customer; anonymous user gets the existing "سجّل الدخول" message. Commit.

### Task 6: Replies and status timeline
**Files:** Create `src/app/requests/[id]/page.tsx`, `src/components/garage/request-detail.tsx`.
**Interfaces:** Consumes: `part_request_replies`, `choose_reply`, `requestStatusLabel`, `priceLabel`, `fitmentLabel`. Produces: `export function RequestDetail(props: { id: string }): JSX.Element`.
- [ ] Show replies as cards (supplier business name from `supplier_applications` is NOT readable by customers, so show "مورد معتمد" plus availability, lead time, `priceLabel`, `fitmentLabel(null)`), a "اختر هذا العرض" button calling `choose_reply`, and a timeline of the five statuses with the current one highlighted.
- [ ] Empty state: "لا توجد عروض بعد" (no placeholder or demo offers).
- [ ] Verify: build passes; on the dev branch, choosing a reply moves the request to `supplier_chosen` and the other replies show as declined. Commit.

### Task 7: Hand-off
- [ ] Open one PR per task branch (`feat/request-first-<n>`), each with the verification output. Ask the owner for approval before applying the Task 3 migration to the live project; after approval apply via `apply_migration` and re-run the RLS script against live inside a rolled-back transaction.

## Out of this plan
Spec step 4 "Notifications" needs a provider decision (email/WhatsApp/push) and credentials; it gets its own brainstorm and plan.
