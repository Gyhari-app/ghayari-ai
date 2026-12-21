# GHAYARI (غياري)

Arabic-first UAE automotive spare-parts marketplace for customers, stores, distributors and suppliers. Commission on successful sales.

Stack: Next.js App Router, TypeScript, Supabase (Auth, Postgres, RLS).

## Development
```bash
npm ci
npm run dev        # http://localhost:3000
npm run typecheck && npm run lint && npm run build
```

## Environment
| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Supabase anon key (public, protected by RLS) |
| `NEXT_PUBLIC_SITE_URL` | recommended | Canonical site URL for metadata, robots and sitemap |

Never put service-role keys or provider secrets in client code. See `AGENTS.md` for engineering rules.
