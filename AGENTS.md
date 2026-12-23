# ZEHAB (زهاب) Engineering Agent Instructions

## Product mission
Build ZEHAB: an Arabic-first, bilingual-ready UAE automotive spare-parts marketplace for customers, stores, distributors and suppliers. The business model is commission on successful sales.

## Working rules
- Preserve existing user data and production resources. Never drop, truncate, rename or recreate existing tables without explicit approval.
- Work on feature branches and use pull requests; do not push feature work directly to main.
- Before database changes, inspect the live schema, RLS policies, constraints and current data. Prefer additive migrations.
- Never expose Supabase service-role keys, provider secrets or private supplier credentials in client code.
- Do not claim fitment is confirmed unless a verified source supports it. Keep OEM/MPN aliases and vehicle fitments distinct.
- Treat supplier offers as separate from canonical catalog products.
- Do not scrape behind logins, bypass bot controls, or collect data contrary to provider terms. Prefer official APIs, licensed feeds and permitted public pages.
- Record source, retrieval time, sync status and import errors for every data ingestion workflow.
- Require explicit human approval for payments, payouts, destructive actions and changes to production security settings.
- Keep Arabic RTL, accessible contrast, responsive mobile layouts and 44px minimum touch targets.
- Use realistic labels and mark sample/demo data clearly. Never invent live inventory, prices, delivery promises or seller ratings.

## Architecture
- Existing stack: Next.js App Router, TypeScript, Supabase Auth/Postgres/RLS.
- Existing canonical catalog: catalog_products, catalog_product_numbers, catalog_vehicle_fitments.
- Supplier offer layer: catalog_supplier_offers and catalog_sources.
- Part requests: marketplace_part_requests.
- Keep customer, seller and owner/admin experiences separated by authorization, not merely hidden navigation.

## Agent workflow
1. Inspect relevant files and database schema before editing.
2. Make the smallest coherent change on the active feature branch.
3. Run typecheck, lint and build when an execution environment is available.
4. Verify database reads/writes with safe test queries.
5. Summarize changed files, checks, known gaps and next steps.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
