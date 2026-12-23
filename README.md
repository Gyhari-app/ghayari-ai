# زهاب (ZEHAB)

Request-first marketplace for car spare parts in the UAE: customers post a request, approved suppliers send offers, the customer picks one.

## Run

Copy `.env.example` to `.env.local`, fill in the Supabase URL and anon key, install the locked dependencies with npm, then:

```bash
npm run dev                  # http://localhost:3000
npm run lint && npm run typecheck && npm test && npm run build
```

Never put a service-role key in a `NEXT_PUBLIC_` variable.

## Operate

- `/admin` shows whether the site and database answer, and what needs follow-up. Only accounts with `app_metadata.role = "admin"` see it.
- `/api/health` returns 200 when the database answers and 503 when it does not.
- `NEXT_PUBLIC_SUPPORT_EMAIL` must be set, or the complaints page has no contact address.
- `NEXT_PUBLIC_SITE_URL` must be the public address, or the sitemap stays empty and pages carry no canonical link or structured data. Redeploy after changing it.
- Database notes and tests: `supabase/README.md`.

## AI-assisted part request (optional)

Server route `/api/ai/part-draft` suggests a part name and notes from a photo, a voice clip or text. It is off by default, and each suggestion costs money, so only the owner should turn it on. Needs the `consume_ai_quota()` function from the request-first migration (20 suggestions per user per day).

| Variable (server only) | Meaning |
| --- | --- |
| `AI_ASSIST_ENABLED` | `1` turns the feature on. Anything else is off. |
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway key. Not needed on Vercel when the project uses OIDC. |
| `AI_PART_MODEL` | Optional gateway model id that accepts image and audio input. Default `google/gemini-3-flash`. |
