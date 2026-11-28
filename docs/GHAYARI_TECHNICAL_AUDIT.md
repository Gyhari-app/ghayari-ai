# GHAYARI technical audit

Audit date: 2026-11-29
Repository: `Gyhari-app/ghayari-ai`
Audit branch: `integration/write-test-2026-11-29-0207`
Supabase project: `hasovqdrmqwfipqmexkz` (Ghyari)

## Verified state

- Supabase project status: `ACTIVE_HEALTHY`, PostgreSQL 17.
- The public schema contains 22 tables. All inspected tables have RLS enabled.
- Seeded reference data exists: 14 catalog categories and 24 part systems.
- Core marketplace data tables are currently empty: `catalog_products`, `catalog_product_numbers`, `catalog_vehicle_fitments`, `catalog_supplier_offers`, and `marketplace_part_requests`.
- Three catalog source records exist, but live supplier feeds and licensed data access have not been verified.
- No deployed Edge Functions were confirmed during the earlier project inspection.

## Application blockers

1. The current Next.js UI is a workshop inventory interface, not yet the intended multi-supplier spare-parts marketplace.
2. The dashboard queries `garage_products` and `garage_stock_movements`; these tables are not present in the inspected Supabase schema.
3. Product creation calls `create_garage_product`; this RPC was not found in the inspected database functions.
4. Supabase URL and public key configuration fall back to placeholder values in `src/lib/supabase/env.ts`. Production configuration must be validated before release.
5. `middleware.ts` was not found. Auth/session refresh and protected-route behavior need a deliberate review.
6. Package dependencies use `latest` rather than pinned versions. Dependency versions and lockfile must be reviewed before changing packages.

## Security and performance observations

- RLS is enabled on all inspected public tables.
- The Supabase security advisor reported five RLS-enabled tables without policies: `GHyari`, `appdeploy_profiles`, `catalog_import_errors`, `catalog_sources`, and `catalog_sync_runs`. Their intended access model must be checked before adding policies; do not expose operational logs or source configuration by default.
- The performance advisor reported nine policies with per-row auth-function evaluation. Review and, where semantically equivalent, wrap auth calls in scalar subqueries such as `(select auth.uid())`.
- The advisor also listed unused indexes. Do not remove them while the catalog is empty or before representative query patterns and workload are known.

## Safe changes made on this branch

- Updated application metadata to identify the product as GHAYARI.
- Updated the shared brand component from Torque to GHAYARI.
- No production database schema, data, secrets, or main-branch files were changed.

## Next implementation sequence

1. Reconcile the frontend data model with the existing catalog schema; remove references to nonexistent garage tables and RPCs.
2. Define a development database branch and migration plan before any schema changes.
3. Implement catalog search, part-number normalization, vehicle fitment, supplier offers, and quote requests against the real schema.
4. Implement supplier ingestion only for documented, permitted APIs/feeds; keep credentials server-side and record source freshness and errors.
5. Add owner-only administration, role checks, audit logs, and policies based on explicit access requirements.
6. Pin dependencies, run lint/build/tests, verify auth/RLS behavior, then open a reviewable pull request.

## Verification limits

This audit was based on repository file reads and Supabase project/table/advisor metadata. A full local build, browser QA, end-to-end auth test, and live supplier integration test have not yet been run.
