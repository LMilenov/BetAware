# Stage 6 controlled release

**Status:** Stage 6 is complete within the agreed production verification scope. Both Render services are Live at `c3d5d34688034e197bcb0216763d01d63b35f514` per user confirmation. Remaining items are operational follow-ups.

- Verified application-code candidate: `7b8cc9b35e9d7b6f1c31f842a979112988bd55ef`. The integrated production SHA adds the approved CI fix and release documentation. The completion record is documentation-only and remains local.
- Previous rollback revision: `68fcc416cc4b39b85494eba2a92c26eeda94d59d`.
- No migration, schema change, permanent index, dependency exception beyond the documented Angular tooling, or planned catalog or credential changes.
- Trivy completed the local Linux amd64 scan. See [engineering results](stage-6-engineering.md) for the exact image index, runtime manifest, DB date and findings. Review findings again if Render uses a different base digest or advisories change.
- GitHub-hosted Backend and Frontend jobs succeeded for the deployed SHA. Detailed logs returned HTTP 403, so exact hosted test counts were unavailable. [GitHub CI run](https://github.com/LMilenov/BetAware/actions/runs/46888082111)

## Production completion record

On December 2, 2026, the owner confirmed both Render services Live at `c3d5d34688034e197bcb0216763d01d63b35f514`. The API deployed automatically after CI. Angular became Live at 15:34 as shown in the owner-reported Render Events screenshot, following **Deploy latest commit**. The screenshot records the previous `68fcc41` deployment as automatic and shows no skipped or failed automatic event for `c3d5d34`. The owner confirmed no Build Filters are configured and both services retain **After CI Checks Pass**. The reason Angular needed a manual deployment remains unconfirmed. Verify Angular Auto-Deploy during the next legitimate frontend release.

The public asset comparison matched all 16 Angular JS/CSS files byte for byte with the verified build. The owner visually confirmed the Transactions tablet correction at 768 px. Both API health endpoints returned HTTP 200 with `Healthy`, and the owner configured Render Health Check Path to `/health/live`. Public checks also confirmed anonymous 401 with Bearer, expected CORS behavior and a safe empty 404 response.

| Owner-confirmed production smoke group | Passed |
|---|---:|
| Authentication | 3/3 |
| Transactions | 6/7 |
| Dashboard | 5/5 |
| Alternatives and Investments | 3/3 |
| Technical checks | 3/3 |
| **Total** | **20/21** |

There were zero reported failures. Multi-page pagination is the single unverified production case and passed the local end-to-end test. Physical mobile date-picker behavior also remains outside the verified scope.

The owner enabled the four frontend security headers and initially used CSP in Report-Only. After switching to enforcement with the same tested policy, the owner confirmed **9/9** clean browser checks: login, Dashboard and charts, Transactions, Alternatives and six icons, Investments, fonts and visual design, API requests, no CSP violations, and logout. Anonymous public HTTP checks of `/`, `/login` and `/transactions` independently confirmed the exact enforcing policy and the four headers. The recalculated stylesheet handler hash was `sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc=`. The report-only header was absent on those responses. [CSP policy and maintenance](production-runbook.md#angular-static-site-headers)

Production ingress and independent rate-limit partitions remain unverified. Production lockout was not deliberately triggered, and existing production Admin membership was not independently reverified during Stage 6. The exact Render-built image was not independently scanned. See the [engineering results](stage-6-engineering.md) for the local container and dependency findings. These follow-ups remain operational work.

## Pre-push compatibility gate

The release owner confirmed both Render services are configured for **After CI Checks Pass**. The approved strategy is automatic deployment of both services after the two CI jobs succeed for the same pushed SHA. The services can finish deployment independently. The older Angular uses the same API routes and contracts, and the candidate Angular changes only the Transactions heading layout in application source. Both API revisions use HS512 and honor Render's `PORT` or the default 10000. No schema or data migration is required.

Before integrating or pushing, confirm both services are still Live at the expected Stage 5 revision and the following existing API settings are compatible. Record only the confirmation, never secret values.

- Existing JWT signing key is at least 64 UTF-8 bytes. JWT issuer and audience are nonempty. Preserve the existing key and claims configuration. Preserve the current JWT lifetime and database connection.
- Every configured CORS origin is canonical HTTP(S) with no wildcard, path, query, fragment or final slash. The allowed list includes `https://betaware-client.onrender.com`.
- `ForwardedHeaders_Enabled`, `ASPNETCORE_FORWARDEDHEADERS_ENABLED` and `DOTNET_FORWARDEDHEADERS_ENABLED` are unset or false. Keep `TrustedProxyHeaders` empty unless explicit ingress entries and a finite positive hop limit have already been verified.
- `Admin__BootstrapEnabled` is absent or false. `PORT` is valid for Render. Leave the existing TCP health check or previously verified anonymous HTTP check in place for the rollout.

If any mandatory item is unknown or incompatible, stop before push. Address mismatches only with separate approval. See the [runbook](production-runbook.md).

## Integration and automatic deployment

1. **Approved Git operator:** verify the clean Stage 6 branch, expected local main and actual remote main. After the compatibility gate passes, run the fast-forward integration and verify the resulting revision before pushing.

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
     git diff --exit-code 7b8cc9b35e9d7b6f1c31f842a979112988bd55ef "$release_sha" -- API API.Tests client Dockerfile .dockerignore
     git -c core.whitespace=cr-at-eol diff --check 68fcc416 "$release_sha"
     remote_before_push="$(git ls-remote --exit-code origin refs/heads/main)"
     test "$remote_before_push" = "$remote_before"
     git push origin main
     remote_after="$(git ls-remote --exit-code origin refs/heads/main)"
     test "$(printf '%s\n' "$remote_after" | cut -f1)" = "$release_sha"
     printf 'Release SHA: %s\n' "$release_sha"
   )
   ```

2. Check **Actions → CI** for the exact release SHA. Require **Backend** and **Frontend** to finish successfully and inspect test counts, including PostgreSQL, migrations and timezone cases. GitHub-hosted success is separate from local actionlint and test results. Confirm neither job was skipped. Render can treat skipped or neutral checks as passed. If either job fails or is skipped, hold production verification and investigate. Do not manually trigger deployment or bypass the gate. [GitHub Actions](https://github.com/LMilenov/BetAware/actions) · [Render CI conditions](https://render.com/docs/deploys#integrating-with-ci)
3. **Release owner:** after both services show the same release SHA as Live, verify safe startup, API and client compatibility, anonymous health and the smoke checklist. Compare the selected base image digest with the local scan if Render build evidence provides it. The locally scanned Docker image is not the Render build.
4. **Release owner, with separate configuration approval:** once `/health/live` responds correctly on the new API, set it as the Render API health path. Keep readiness as a manual verification. Add the approved Angular `/*` headers and validate the Render-built bundle under report-only CSP before enforcement. Keep proxy trust unchanged until live ingress and partition evidence is verified. [Render health checks](https://render.com/docs/health-checks) · [Render static-site headers](https://render.com/docs/static-site-headers)
5. Record the deployed SHA, CI evidence, smoke results and remaining follow-ups after user confirmation.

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
