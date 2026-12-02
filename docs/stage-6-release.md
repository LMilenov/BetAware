# Stage 6 controlled release

**Status:** local pre-release checks complete. Integration, publishing, provider changes and production verification require separate approval.

- Verified application-code candidate: `7b8cc9b35e9d7b6f1c31f842a979112988bd55ef`. Subsequent documentation-only commits are release records. Use the exact integrated main SHA for both CI jobs and both Render services.
- Last known good production revision: `68fcc416cc4b39b85494eba2a92c26eeda94d59d`.
- No migration, schema change, permanent index, dependency exception beyond the documented Angular tooling, or planned catalog or credential changes.
- Trivy completed the local Linux amd64 scan. See [engineering results](stage-6-engineering.md) for the exact image index, runtime manifest, DB date and findings. Review findings again if Render uses a different base digest or advisories change.
- GitHub workflow syntax and equivalent local steps passed. The first hosted run remains pending.

## Preflight and CI after approval

1. **Release owner in Render:** for each linked service, open **Settings → Auto-Deploy**, select **Off**, save and confirm both services still show the Stage 5 revision. Check the rollback choice, expected environment and recovery window without copying secret values. If either service is still on On Commit, stop before push. [Render deployment settings](https://render.com/docs/deploys)
2. **Approved Git operator:** verify the actual remote SHA and a clean tree. With the expected ancestry below, fast-forward local main. Stop if remote main changes or fast-forward fails. Keep the Stage 5 and 6 branches.

   ```bash
   (
     set -eu
     test -z "$(git status --porcelain)"
     remote_before="$(git ls-remote --exit-code origin refs/heads/main)"
     test "$(printf '%s\n' "$remote_before" | cut -f1)" = 68fcc416cc4b39b85494eba2a92c26eeda94d59d
     test "$(git rev-parse main)" = 32af0aebc721f416bc57cc37d2aa4585d2ed6ff2
     git switch main
     git merge --ff-only stage-6-production-hardening
     release_sha="$(git rev-parse HEAD)"
     git diff --exit-code 7b8cc9b35e9d7b6f1c31f842a979112988bd55ef "$release_sha" -- API API.Tests client Dockerfile .dockerignore .github
     git push origin main
     remote_after="$(git ls-remote --exit-code origin refs/heads/main)"
     test "$(printf '%s\n' "$remote_after" | cut -f1)" = "$release_sha"
     printf 'Release SHA: %s\n' "$release_sha"
   )
   ```

3. **Release owner or approved Git operator:** verify the remote main ref equals the saved SHA. The push triggers the **CI** workflow. In GitHub **Actions → CI**, open the run for this exact SHA and require successful **Backend** and **Frontend** jobs. If it does not start, use **Run workflow → main** only after confirming main still equals the release SHA. Stop if either check fails, is skipped, or targets another commit. Keep both services off.
4. **Release owner in Render:** compare existing JWT/DB configuration, explicit Angular CORS origin, bootstrap default, PORT and proxy switches against the [runbook](production-runbook.md). Keep startup values and the current proxy trust unchanged if compatible. Resolve any incompatible configuration with separate approval. No schema deployment is required.

## API first, then Angular

5. **Release owner in Render:** open API **Deploys → Manual Deploy → Deploy a specific commit** and use the exact green SHA. After Live, confirm safe startup logs, the configured port, `GET /health/live` and `GET /health/ready` both HTTP 200 with body `Healthy`, no-store, anonymous 401 and the existing Angular flow. Compare the selected base image digest with the local scan if Render build evidence provides it. Stop if startup, readiness or compatibility fails.
6. **Release owner in Render:** once the new path exists, open API **Settings → Health Checks → Edit**, set `/health/live` and save. Use readiness as a manual deployment gate. Confirm after a cold start when feasible. Do not induce a production outage. [Render health checks](https://render.com/docs/health-checks)
7. **Release owner in Render:** deploy Angular at the same SHA via **Deploys → Manual Deploy → Deploy a specific commit**. Verify the SPA rewrite and existing cross-origin HTTPS calls. In the static site's headers configuration, add the recommended `/*` headers and the report-only CSP described in the runbook. Inspect root and direct-route headers, scripts, charts, SVGs, fonts and API network requests. Enable enforcing CSP only under the approved strategy after this succeeds. [Render static-site headers](https://render.com/docs/static-site-headers)
8. **Release owner:** complete and record the smoke checklist below. Restore Auto-Deploy only after the release is stable. Render documents **After CI Checks Pass** for connected repos. Verify the option exists on both service dashboards and detects both hosted jobs. Render can count skipped or neutral checks as passed, so preserve required successful jobs in GitHub where available. If validation or the option is unavailable, keep Auto-Deploy Off and deploy only an explicitly verified green SHA. [Render CI conditions](https://render.com/docs/deploys#integrating-with-ci)
9. **Approved Git operator:** record the deployed SHA, checks and any limitations in project documentation after user confirmation. Avoid redeployment solely for a documentation update only under approved workflow settings.

## Production smoke checklist

- Match Render revisions and GitHub checks. Verify cold startup, health bodies, no-store and safe logs.
- Verify login, logout, protected routes, anonymous bearer challenge, explicit CORS and applicable client/API headers. Follow the [proxy and Identity procedure](production-runbook.md#proxy-rate-limiting-and-identity). Do not intentionally cause 429 or lockout in production.
- Verify transaction list, pagination, date and category filters, Dashboard custom ranges and statistics. Test writes only under separate approval on disposable records and clean up those exact IDs.
- Verify six approved Alternatives records, exact EUR rendering, SVG icons, one catalog GET, and Investments. Inspect Console and Network without recording tokens or private payloads.
- Confirm database connectivity, schema status, recovery reference and rollback availability. Record which checks were manual, automated, observed and still unverified.

## Rollback

1. Set both services to Auto-Deploy Off and capture safe failure evidence. Check whether Render retains the known good deploy. Free-tier rollback history can limit available releases. An approved rebuild of the known good SHA remains an option. [Render free plan and rollback](https://render.com/docs/free)
2. If the failure is client-only, restore previous Angular, remove or revert any newly enforced CSP as appropriate, and verify against the new API. For API failures, restore the previous health-check configuration before returning the API to `68fcc416cc4b39b85494eba2a92c26eeda94d59d`. Restore Angular as needed. Keep signing values and restore only the settings changed during release.
3. Repeat read-only smoke tests. An application rollback needs no schema rollback. Consider database recovery only after actual data damage and separate approval, with a plan to preserve writes after the recovery point.
