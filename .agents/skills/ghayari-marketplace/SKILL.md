---
name: ghayari-marketplace
description: Build and maintain GHAYARI, an Arabic-first UAE automotive spare-parts marketplace with a canonical parts catalog, supplier offers, vehicle fitment, customer requests, seller operations and owner administration.
---

# GHAYARI Marketplace Skill

## Product rules
- Primary market: United Arab Emirates. Arabic RTL is the default; preserve English support readiness.
- Marketplace serves buyers, parts shops, suppliers, distributors and wholesalers.
- Revenue model: commission on completed successful sales.
- Visual direction: premium, bright, clean, editorial automotive aesthetic. Avoid dark default themes.
- Mobile-first responsive experience; iPhone Safari is a primary target.

## Domain model
- A canonical part is stored independently from seller/supplier offers.
- Part identifiers include OEM, MPN, EAN/GTIN, cross-reference and supplier SKU; normalize identifiers without losing their original values.
- Vehicle fitment must represent make, model, year range, trim, engine and market where known. Mark fitment confirmed only with reliable evidence.
- Supplier offers carry price, currency, stock, availability, lead time and source timestamps independently of catalog identity.
- Import runs must retain source references, counters, errors and timestamps.

## Safety and data integrity
- Preserve existing Supabase projects and tables; use additive schema changes only.
- RLS is mandatory on every exposed table. Authorization must use trusted app metadata or database ownership, never user-editable user_metadata.
- Keep secrets server-side. Never put service-role credentials in NEXT_PUBLIC variables.
- No fabricated products, prices, ratings, stock or fitment claims.
- Respect source terms and official API restrictions; do not bypass access controls.
- Human approval is required for payouts, refunds, live payment activation and destructive production operations.

## Definition of done
- TypeScript, lint and production build pass.
- Search, category filtering and customer request flows work against the actual Supabase schema.
- Empty states explain when no published catalog records exist.
- Mobile layouts, keyboard navigation and reduced-motion preferences are supported.
- Document remaining integrations honestly.
