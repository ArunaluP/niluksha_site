# CareLink multi-tenant — progress notes (paused 2026-12-01)

**Status:** Phases 1–3 are built and tested **in Claude's workspace only**. Nothing from the multi-tenant work has been copied into `D:\Niluksha_system` yet. Your live system and your PC's code are unchanged.
The full work-in-progress copy is in `D:\Niluksha_system\_carelink_mt_wip\carelink-mt-wip.tar.gz` (project files only, no node_modules/.next).

To resume, say: **"continue the CareLink multi-tenant work from MULTI_TENANT_PROGRESS.md"**. If the workspace was reset, Claude unpacks the archive first.

## Decisions agreed (do not change without asking)
- One shared database; every company row has `tenant_id` (method C).
- The company is found from the web address (Host header → `tenant_domains`).
- Platform admin (CYBERSPACE.LK) manages companies only and never sees their data. They use the etempurl address (`PLATFORM_HOSTS` env).
- Booking/invoice numbers: each company has its own sequence (unchanged format).
- Subscription: expiry date per company. When it expires the company is fully locked. Warning banner 14 days before.
- Hospitals are per company. NIC is unique per company.
- Go-live: test on a copy first, in phases.

## Done and verified
- **Phase 1 (data separation):**
  - Migration `scripts/migrations/020-multi-tenant.ts`: about 7 s on 20k bookings, safe to re-run.
  - Every query filters by company, enforced by `scripts/check-tenant.ts` (part of `npm run lint`).
  - Results: 633/633 API tests and 104/104 cross-company leak tests pass; tsc and eslint are clean.
- **Phase 2/3 (platform + licensing):**
  - `/platform` login, companies list, create company (roles, settings, default package, admin), edit status/expiry, add/remove addresses.
  - Expiry banner, suspended/expired login messages, friendly page for unknown addresses.
  - Browser test: 14/14 checks pass.
- **Redirect fix:** `/session-ended` and the Google Drive connect/callback now stay on the visitor's own address (relative redirects + `requestOrigin()`).
- **Fresh-install SQL:**
  - `database/carelink_phpmyadmin.sql` and `database/care_booking_schema.sql` now include the 020 multi-tenant section.
  - Verified: importing either file gives exactly the same tables, keys and links as a migrated database.

## Where I stopped (next step)
- `database/sample_data.sql` / `sample_sessions.sql` are being updated for `tenant_id`. **One known bug:** in `sample_data.sql`, the final `INSERT INTO sequences` row line got `@t,` added twice/out of step. It gives a "Column count doesn't match" error at about line 132. Fix that line, then re-run both files twice on a fresh test DB (must be repeatable).

## Remaining plan
1. Finish the sample files (above).
2. Docs:
   - README, `docs/API.md` and `docs/DEPLOY_SMARTERASP.md`: the `PLATFORM_HOSTS` env, `npm run create-platform-admin`, `npm run create-company`, and adding `carelink.sadasarana.lk` to company #1 (`INSERT INTO tenant_domains (host, tenant_id) VALUES ('carelink.sadasarana.lk', 1);`).
   - Google OAuth: one redirect URI per company domain.
3. Write go-live steps: full DB backup → test the migration on a copy of live data → rollback plan.
4. Optional: drop `tenantId` from API responses (harmless now).
5. Re-run all tests: 633 API, 104 leak, platform browser test, `npm run lint`, `npx tsc --noEmit`.
6. Copy to the PC: convert the CRLF-list files first, then copy. Then you back up your local DB and run `npm run db:migrate -- --apply`.

## Separate open item (domain)
- `http://carelink.sadasarana.lk` was still giving a 302. We are waiting on your curl result after uploading `deploy-iis\web.config` (header `X-CareLink-Config: http-temp-2`). Also add `COOKIE_SECURE=false` to the server `.env.local` and Recycle.
- For proper HTTPS, ask SmarterASP support for the free SSL.

## Workspace notes (for Claude)
- Format with prettier `--print-width 160`, only on the changed files.
- Test MySQL: `/tmp/my8` port 3307. Test DBs `cb_t3` (main + beta@127.0.0.1) and `f_carelink_phpmyadmin`.
- Platform test address 127.0.0.3; logins `owner@cyberspace.lk / Platform@2026`, `admin@beta.lk / Beta@12345`.
- Playwright scripts are in `/tmp/pw` (`platform.mjs`, `e2e-lib.mjs`). Pre-multi-tenant backup: `/home/claude/nb_before_tenant`.
