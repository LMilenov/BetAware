# Stage 6 controlled release

**Status:** implementation and local verification completed within the documented environment. Production release and verification are pending separate approval.

- Verified code candidate: `ef29c59597b3f44734011f77aab87a2bef970f99`. The closeout documentation commit follows this candidate. After integration, use the exact resulting main SHA for both CI jobs and both Render services.
- Last known good production revision: `68fcc416cc4b39b85494eba2a92c26eeda94d59d`. Stage 5 user-confirmed checks are documented separately.
- Schema: no new EF migration, schema change or permanent index. No production catalog population or administrator changes.
- Dependencies: no NuGet changes. Angular CLI toolchain lock updates and build-scoped Vite and undici overrides only.
- Runtime: non-root Linux amd64 image, graceful SIGTERM shutdown and Render PORT support verified locally.
- CI: GitHub workflow syntax and equivalent local steps passed. The first GitHub-hosted run remains pending.

## Preflight after approval

1. Reverify GitHub main and the exact code candidate. Review the current Render revisions, Auto-Deploy, rollbacks available on the current plan and startup/environment configuration without recording secret values. Pause Auto-Deploy on both services before publishing a release commit.
2. Keep the existing JWT key, issuer, audience and lifetime, verify a 64-byte-or-longer HS512 key, confirm explicit HTTPS CORS origin and keep bootstrap disabled. Preserve the PostgreSQL settings and confirm the documented four-migration state. Keep forwarding default until actual ingress is verified. Record the current eligible recovery reference and retention window before any separately approved production write.
3. Review the final Linux amd64 image with an authorized scanner. Docker Scout required authentication locally. Review remaining dev-only archive-tool warnings and confirm the approved build flow uses the reviewed lockfile.
4. Integrate with history preserved. Verify **Backend** and **Frontend** GitHub checks on the exact candidate SHA. Prefer required checks if repository capabilities allow and retain least-privilege permissions. If a hosted step fails, keep both deployments paused.

## Deploy API, verify, then Angular

1. Manually deploy the approved API revision. Confirm Live, safe startup logs, configured port, database startup and absence of unexpected seeder writes. Verify `GET /health/live` and `GET /health/ready` both return HTTP 200 with only `Healthy`, and no-store.
2. With the new path already available and configuration approval granted, set the API's Render HTTP health check to `/health/live`. Keep readiness as a manual deployment gate. Confirm after a cold start. A database outage can return 503 readiness while liveness stays healthy. Do not induce a production outage.
3. Verify existing Angular compatibility against the new API, then deploy Angular at the same approved SHA. Confirm the SPA rewrite and cross-origin HTTPS requests.
4. Complete and record smoke verification. Add static-site header changes only as an independently approved and compatibility-tested change. Restore automatic deployment after success only under the approved strategy. Render documents **After CI Checks Pass** for connected repos. If the setting or required GitHub checks are unavailable, leave deploy manual and deploy only an exact green SHA. [Render deployment and CI](https://render.com/docs/deploys#integrating-with-ci)

API-first rollout is recommended because host settings, startup validation and health-path sequencing affect the backend. Angular source and wire contracts are compatible with Stage 5, so the existing client can remain live during API validation. Simultaneous On Commit rollout leaves no opportunity to verify configuration before traffic switches.

## Production smoke checklist

- Match both Render service revisions and successful GitHub checks. Verify cold startup, liveness, readiness, safe body and production log correlation.
- Login and Logout with an authorized account, protected routes, bearer challenge for an anonymous request, CORS for the actual client origin, no-store and the applicable security headers.
- Confirm actual ingress trust through provider evidence and an authorized controlled setup. Observe isolated clients and safe 429 handling without flooding production, exhausting a shared quota or repeatedly failing logins. Record proxy partitioning, stored Identity lockout and Admin membership separately as pending if they cannot be safely demonstrated. Confirm the bootstrap setting is disabled before any authorized cleanup of obsolete variables.
- Check transactions, pagination, date and category filters and Dashboard range/statistics. Exercise CRUD only on approved disposable records and clean up those exact IDs. Use local evidence for any pagination, authorization or outage case that cannot be reproduced safely live.
- Check the six approved Alternatives records, exact EUR rendering, icons and one catalog GET. Verify Investments and non-guaranteed illustrative estimates. Inspect browser Console and Network for regressions without recording private request data.
- Confirm database connectivity, current schema history and rollback availability. Record which checks were manual, automated, observed and unverified.

## Rollback

1. Pause Auto-Deploy on both services and capture safe failure evidence. Check whether Render retains the known good deploy. Free-tier rollback history can limit which historical deploys are directly available. Rebuild the known good revision through an approved history-preserving deployment if required. [Render free plan and rollback](https://render.com/docs/free)
2. For a client-only issue, restore the previous Angular bundle and verify against the new API. For an API issue, restore the previous health-check configuration before returning the API to `68fcc416cc4b39b85494eba2a92c26eeda94d59d`. Restore Angular too if the coordinated rollout requires it. Restore only provider settings changed during the release and keep signing values stable.
3. Perform read-only smoke tests after rollback. A Stage 6 application rollback requires no schema rollback. Consider database recovery only after actual data damage and separate approval, preserving writes after the recovery point. See [production runbook](production-runbook.md).
