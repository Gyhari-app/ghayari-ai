# Handoff: closed trial is live (2026-12-22)

## State
- Branch `feat/request-first-marketplace`; draft PR #12 (CI `validate` passed on c1abda9). Not merged.
- Tasks: request-first marketplace and AI phase 1 (suggest part description) are built and reviewed. Designs and plans are under `docs/superpowers/`.
- Migration `20261221100000_ghayari_request_first.sql` IS APPLIED to live Supabase `Ghyari app` (ref fqgwvsoppcduhtpojqgt), owner-approved. Recorded there as `ghayari_request_first` with a different timestamp. Schema fingerprint matched the tested file. Further DB changes need a new additive migration.
- Trial: Vercel project `ghayari-beta` (team ahmed-3c2a), https://ghayari-beta-ahmed-3c2a.vercel.app, behind Vercel Authentication, built from c1abda9, AI off.
- Live data at apply time: no users, no requests, no suppliers, no admin.

## Waiting on the owner
1. Add `https://ghayari-beta-ahmed-3c2a.vercel.app/auth/callback` to Supabase Auth Redirect URLs.
2. Sign up, then approve making that account admin (app_metadata.role='admin'), approve a test supplier, run one request end to end.
3. The owner asked for "a new page inside the site" but has not said which. Ask. Options offered: admin requests page with fulfil/cancel (recommended; needs a new migration and approval); customer landing page; supplier guide.

## Open gaps
- Nobody can set a request to fulfilled or cancelled.
- Not tested: UI against real Supabase, real AI model (needs paid key), real devices/iOS.
- `npm audit`: cross-spawn critical (Windows only). `/supplier` in robots after PR #10.
- Deferred minors are listed in the PR description and earlier reviews.
- Security note for the owner: project `ghayari-app` on Vercel has readable secrets (service role key, DB password); mark Sensitive and rotate.

## Standing limits from the owner
No merge, no push to main, no payments, no paid resources (Supabase branch, AI key) without explicit approval. Each live DB or data change needs explicit approval. Do not touch `ghayari-platform` or bucket `g1`. Use `npx npm@11`. Reply in Arabic.

## Added later on 2026-12-22
- Pages: `/admin/requests` (fulfil/cancel), `/how-it-works`, `/supplier-guide`.
- Migration `20261222090000_ghayari_admin_request_status.sql` IS APPLIED to live (owner-approved), recorded as `ghayari_admin_request_status` with a different timestamp. Live function bodies match the file. Not yet exercised against live data (no requests or admin exist).
- `npm audit fix` updated the lockfile (0 vulnerabilities).
- The trial deployment (`ghayari-beta`, owner-approved) now runs 04c995f and includes these pages (dpl_6Rumw9nmpM6C4aqMZwsxhgAnUnSn).
