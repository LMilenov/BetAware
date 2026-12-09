# BetAware production runbook

## Current production baseline

The owner confirmed both Render services Live at `b23ddaebcfb73fb8230469d28fbb9ffce2d0b624` with **After CI Checks Pass** enabled. The API health check path remains `/health/live`. Angular required manual deployment after successful CI during both Stage 6 and v1.1. Diagnosis is tracked separately. [v1.1 production evidence](v1.1-investment-release.md#production-verification-and-completion) · [Stage 6 historical baseline](stage-6-release.md#production-completion-record)

## Startup and configuration

Deployment topology: Render Docker web service for the API, Render static site for Angular, and Neon PostgreSQL. The Docker process runs as the built-in .NET non-root user and receives termination signals directly. Render supplies `PORT` or the image uses 10000. The live v1.4 static build configuration uses Node.js 24, `npm ci` and `npm run build` from `client`. The proposed v1.5 Phase A transition to Bun requires separate approval. Follow the [Phase A transition procedure](v1.5-build-security-preparation.md#render-transition-for-owner-approval). Preserve the `dist/client/browser` publish directory and the SPA rewrite to `/index.html`.

Store the existing database string and signing material in provider-managed secret environment values. Preserve the JWT key, issuer, audience and current lifetime during rollout. Confirm without logging values that the existing HS512 key is at least 64 UTF-8 bytes. Configure explicit Angular HTTPS origin `Cors__AllowedOrigins__0`, keep `Admin__BootstrapEnabled=false`, and do not enable blanket forwarding environment switches. Refer to the README for placeholder names.

The application checks investment defaults before listening and fails with a safe startup diagnostic if the database is unavailable. A failed startup is distinct from a process that stays live and loses readiness. Provision schema separately only under an approved migration plan. Stage 6 has no schema changes or permanent index.

## Health and troubleshooting

| Probe | Healthy | Dependency failure |
|---|---|---|
| `GET /health/live` | 200 with `Healthy` | Still 200 if the process responds |
| `GET /health/ready` | 200 with `Healthy` | 503 with `Unhealthy` |

Both are anonymous and uncacheable. Readiness issues a bounded `SELECT 1`. Both returned HTTP 200 and `Healthy` during the production review. Observe cold-start behavior and do not create external keep-alive traffic. After the candidate is Live and the path exists, open the API service in Render, select **Settings → Health Checks → Edit**, set `/health/live`, then **Save Changes**, only after separate authorization. Use a manual `/health/ready` check as a release gate. Render also checks running instances and may restart them after sustained failures. Using liveness avoids restart cycles during a Neon outage. If the team later selects readiness for traffic routing, first verify cold connections, the five-second host deadline and behavior during a controlled outage. [Render health checks](https://render.com/docs/health-checks)

Check Render deploy events and startup logs before debugging the client. For a failed API request, use the public trace ID to find the completion and error events. Record the route template, status and exception type. Do not copy raw tokens, transaction data or connection values into logs or tickets. Check whether Neon is available and whether the schema and runtime revision match. Investigate configuration mismatches by checking presence and format rather than printing values.

## Proxy, rate limiting and Identity

The release owner performs these read-only checks after authorization. Keep credentials and JWTs in the existing secret store or in browser memory. Record a commit, UTC time, status and trace ID only. Do not copy raw request headers or use an account's data as test evidence.

1. In the API service's **Environment** and **Settings**, check the presence of the existing database and JWT settings, a signing key of at least 64 UTF-8 bytes, the explicit Angular HTTPS origin, the startup port, and `Admin__BootstrapEnabled=false` or unset. Keep the framework blanket forwarding switches unset or false. Verify safe startup events and both health endpoints on the candidate. Keep the current signing material and database settings.
2. Ask Render to identify the immediate ingress peers seen by Kestrel, stable ingress IPs/CIDRs if available, the hop order, and which edge replaces or appends X-Forwarded-For when a caller supplies it. Render's outbound published ranges describe traffic leaving a service and cannot establish this trust. The ASP.NET Core middleware starts at the transport peer and walks from right to left within the explicit allowlist and hop limit. If evidence is insufficient, keep `TrustedProxyHeaders` empty. An ignored header can lead to shared transport-IP quotas. [Render ingress architecture](https://render.com/articles/how-render-handles-ddos-attacks) · [Render outbound ranges](https://render.com/docs/outbound-ip-addresses) · [ASP.NET Core proxy guidance](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/proxy-load-balancer?view=aspnetcore-10.0)
3. Rehearse trusted and untrusted forwarding, 429/Retry-After, client separation, independent 10/minute Login and 5/10-minute Register policies and account lockout in the isolated tests or a separately approved staging environment. If provider evidence confirms the exact chain, configure only the smallest verified `TrustedProxyHeaders__KnownProxies__0` or `KnownNetworks__0` entries and a finite `TrustedProxyHeaders__ForwardLimit` in a separately approved change. Establish partition separation with controlled staging evidence. Two ordinary production logins succeeding does not prove distinct buckets. Do not intentionally exhaust a production quota or provoke lockout. Record any naturally observed 429 with route, time and Retry-After availability, leaving definitive live partition verification open until safe evidence exists.
4. Sign in once with the approved existing administrator and once with a regular smoke-test account if available. Verify successful login and logout, a protected read and anonymous 401. The owner can confirm the existing role claim locally in memory and discard the token. No role writes, new accounts, password resets or repeated failed logins are required. The persisted role and lockout transitions are already tested locally. Real persisted production lockout remains unexercised unless a separately approved staging fixture is suitable.
5. Where a production database read is separately approved, the owner can verify aggregate membership and lockout eligibility in Neon using a read-only transaction. Check the expected project, branch and database first. Keep only the aggregate counts and never include user identifiers.

```sql
BEGIN READ ONLY;
SELECT COUNT(DISTINCT user_roles."UserId") AS administrator_count
FROM "AspNetUserRoles" AS user_roles
JOIN "AspNetRoles" AS roles ON roles."Id" = user_roles."RoleId"
WHERE roles."NormalizedName" = 'ADMIN';
SELECT COUNT(*) FILTER (WHERE "LockoutEnabled") AS lockout_enabled,
       COUNT(*) FILTER (WHERE NOT "LockoutEnabled") AS lockout_disabled
FROM "AspNetUsers";
COMMIT;
```

These counts confirm membership and eligibility. Use the existing bootstrap setting check separately. Missing expected Admin membership or unexpected bootstrap enablement blocks release until the owner investigates. Do not remove obsolete bootstrap environment variables in the same verification step.

## Angular static-site headers

The four frontend headers and enforcing CSP are active at path `/*` on the Stage 6 release. The owner tested report-only before enforcement and confirmed 9/9 browser checks after the switch. Public HTTP closeout verified the root and direct SPA responses. Use the rollout guidance below for future policy changes. [Render static-site headers](https://render.com/docs/static-site-headers)

| Header | Value | Rollout |
|---|---|---|
| X-Content-Type-Options | `nosniff` | Recommended |
| Referrer-Policy | `no-referrer` | Recommended |
| X-Frame-Options | `DENY` | Recommended. This also covers the report-only period. |
| Permissions-Policy | `camera=(), microphone=(), geolocation=()` | Optional. The current client does not use these features. |
| Content-Security-Policy-Report-Only | Policy below | Recommended first step. Inspect the browser Console and the served HTML. |
| Content-Security-Policy | Same policy | Enable only after the actual Render-built bundle and smoke tests pass. Replace the report-only entry. |

```text
default-src 'none'; script-src 'self'; script-src-attr 'unsafe-hashes' 'sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc='; style-src 'self'; style-src-elem 'self' 'unsafe-inline'; style-src-attr 'none'; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://betaware-api.onrender.com; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; object-src 'none'
```

Angular adds inline style elements, so the exception applies only to style elements. The script attribute hash authorizes the exact generated `this.media='all'` stylesheet activation handler. Recalculate SHA-256 over the exact served `onload` attribute after Angular builder updates or other changes that affect generated HTML or CSS loading. Verify the generated and publicly served value before enforcement. If it changes or disappears, adjust the hash entry and rehearse the revised policy in Report-Only. Asset filename hashes do not identify this handler. The optimized local bundle requests font files from `fonts.gstatic.com`. Before enforcement check the actual Render HTML, external CSS/font dependencies, all route bundles and header values. The test enforced the policy locally on the production bundle, served the API's actual HTTPS origin through a loopback TLS gateway, and sent no requests to the production API. Keep other provider HSTS settings unchanged until independently verified. If an updated bundle violates CSP, revert CSP to report-only and keep the other headers while investigating.

## Database recovery and rollback

Confirm that the Neon project, branch and database are the intended production resources. The database name was previously verified as a leading tab and `betaware` (HEX `096265746177617265`). Keep the four applied migrations. Capture a recovery reference and confirm the current history window before any separately approved production change. A timestamp is not an independent backup. Neon currently documents up to six hours or 1 GB of changes on Free. The effective branch window and snapshot or branch quota must be checked before relying on recovery. Document which later valid user writes would need preservation before considering point-in-time recovery. If data recovery is separately authorized, validate the restored state on an isolated branch or database first, compare counts and recent writes, and approve a reconciliation plan before any cutover. Never overwrite the live branch for an application-only rollback. [Neon plan and recovery limits](https://neon.com/docs/introduction/plans)

For an application regression, pause Auto-Deploy before changing versions. On a client-only issue, restore the previous client and smoke-test. For an API regression, restore the previous API-compatible health-check configuration before returning the API to the known good revision. Existing signed tokens can be preserved by retaining the existing signing settings. Restore provider configuration only for values changed by the release. [Release and rollback steps](stage-6-release.md)

## CI

GitHub Actions runs on PRs to main, pushes to main and manual dispatch with read-only repository permissions. Verify both jobs on the candidate SHA before any production deployment. Render **On Commit** does not wait for CI. For Stage 6 the release owner approved and confirmed **After CI Checks Pass** on both connected Render services. Complete the production compatibility gate before push and require successful hosted Backend and Frontend checks on the exact release SHA. If it is unavailable, keep manual deploy behind a verified SHA. Require backend and frontend checks on main if the GitHub plan supports it. [Render CI integration](https://render.com/docs/deploys#integrating-with-ci)

## v1.1 investment release

The v1.1 production build retained the Stage 6 policy and the exact Angular stylesheet handler hash, independently verified against public HTML. Recheck the actual served HTML and assets after each frontend deployment. The additive endpoint needs an API-first rollout because the v1.1 client relies on it. Keep After CI Checks Pass and confirm each provider deployment independently. The expansion uses a separately approved data-only PostgreSQL transaction with exact database targeting and an insert journal, and requires no migration. [v1.1 release, preflight and rollback](v1.1-investment-release.md)

## v1.2 mobile production verification

The initial rollout and responsive date-control correction used the unchanged compatible API. For future releases, compare entry HTML and the files it actually references. A Google Fonts response difference can alter inlined font URLs and the emitted stylesheet filename. Check exact hashes first, then compare any mismatch narrowly and verify actual font use with browser network evidence and the Font Loading API. The corrective release retained the exact stylesheet-handler hash and all four existing headers.

Keep **After CI Checks Pass**. Confirm the provider event before classifying a rollout as automatic. The historical Angular Auto-Deploy problem remains open. See the [v1.2 production record and rollback procedure](v1.2-mobile-release.md#final-production-acceptance).

## v1.3 Alternatives production release

The approved v1.3 catalog-first release preserved the original six records and added eighteen through the Admin API, before one ordinary push. The owner confirmed the previous frontend displayed all 24 records. For future catalog operations, use a fresh full read-only inventory, a single authorized writer, the approved payloads and a private resumable journal. Skip completed creations and reconcile ambiguous results through the exact stored fields and authenticated API reads. The six-hour Neon Restore window is historical evidence from this release.

Keep **After CI Checks Pass** and the existing enforcing CSP. For v1.3 there was no visible Angular Auto-Deploy event after successful CI for the exact release SHA. The approved frontend-only manual fallback succeeded. The underlying recurring issue remains open. See the [production record and rollback procedure](v1.3-alternatives-release.md#final-production-acceptance).

## v1.4 account management release preparation

The v1.4 candidate needs an encrypted Data Protection key ring in PostgreSQL to send production password reset and email verification links. Production delivery remains gated on a separately approved provider and successful direct-to-inbox verification. Preserve both Render **After CI Checks Pass** settings and the enforcing CSP. Deploy the stamp-aware API before promoting Angular. Expect one-time reauthentication for old JWTs. A rollback to a stamp-unaware API needs coordinated JWT key rotation to prevent revival of previously revoked sessions. See the [v1.4 migration, deployment and rollback plan](v1.4-account-management-release.md).
