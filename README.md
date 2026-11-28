# GHAYARI AI

Arabic-first spare-parts marketplace for the UAE automotive aftermarket.

## Project status

The implementation is being reconciled with the existing Supabase catalog schema. The current UI originated as a workshop inventory prototype and is not yet a complete multi-supplier marketplace.

See [the technical audit](docs/GHAYARI_TECHNICAL_AUDIT.md) for verified blockers, security observations, and the implementation sequence.

## Development principles

- Preserve the existing production database and its data.
- Develop changes on isolated branches and review migrations before applying them.
- Keep supplier credentials server-side.
- Use licensed supplier/catalog data sources and record source freshness.
- Enforce row-level security and owner/admin permissions.
- Do not claim product availability or vehicle compatibility without verified source data.
