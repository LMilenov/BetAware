# BetAware production runbook

## Startup and configuration

Deployment topology: Render Docker web service for the API, Render static site for Angular, and Neon PostgreSQL. The Docker process runs as the built-in .NET non-root user and receives termination signals directly. Render supplies `PORT` or the image uses 10000. The static build uses Node.js 24, `npm ci`, `npm run build` from `client` and publishes `dist/client/browser` relative to that directory. Preserve the SPA rewrite to `/index.html`.

Store the existing database string and signing material in provider-managed secret environment values. Preserve the JWT key, issuer, audience and current lifetime during rollout. Confirm without logging values that the existing HS512 key is at least 64 UTF-8 bytes. Configure explicit Angular HTTPS origin `Cors__AllowedOrigins__0`, keep `Admin__BootstrapEnabled=false`, and do not enable blanket forwarding environment switches. Refer to the README for placeholder names.

The application checks investment defaults before listening and fails with a safe startup diagnostic if the database is unavailable. A failed startup is distinct from a process that stays live and loses readiness. Provision schema separately only under an approved migration plan. Stage 6 has no schema changes or permanent index.

## Health and troubleshooting

| Probe | Healthy | Dependency failure |
|---|---|---|
| `GET /health/live` | 200 with `Healthy` | Still 200 if the process responds |
| `GET /health/ready` | 200 with `Healthy` | 503 with `Unhealthy` |

Both are anonymous and uncacheable. Readiness issues a bounded `SELECT 1`. Observe cold-start behavior and do not create external keep-alive traffic. After the candidate is Live and the path exists, open the API service in Render, select **Settings → Health Checks → Edit**, set `/health/live`, then **Save Changes**, only after separate authorization. Use a manual `/health/ready` check as a release gate. Render also checks running instances and may restart them after sustained failures. Using liveness avoids restart cycles during a Neon outage. If the team later selects readiness for traffic routing, first verify cold connections, the five-second host deadline and behavior during a controlled outage. [Render health checks](https://render.com/docs/health-checks)

Check Render deploy events and startup logs before debugging the client. For a failed API request, use the public trace ID to find the completion and error events. Record the route template, status and exception type. Do not copy raw tokens, transaction data or connection values into logs or tickets. Check whether Neon is available and whether the schema and runtime revision match. Investigate configuration mismatches by checking presence and format rather than printing values.

## Proxy and frontend headers

Obtain confirmation of Render ingress peer IPs or CIDRs, forwarding-chain length, and handling of caller-provided X-Forwarded-For from Render or an authorized controlled deployment. Egress or private outbound lists are insufficient evidence. Use `TrustedProxyHeaders__KnownProxies__0` or `TrustedProxyHeaders__KnownNetworks__0`, plus `TrustedProxyHeaders__ForwardLimit` for verified hops only. Keep the explicit empty default until verified. A shared ingress transport address can cause shared quotas. Confirm spoof resistance and distinct real-client partitions with controlled tests and a separate approval. [ASP.NET Core proxy guidance](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/proxy-load-balancer?view=aspnetcore-10.0)

Proposed Render static-site headers, subject to approval and a compatible browser run: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. Start with a report-only CSP and capture browser violations for navigation, fonts, charts, SVGs, forms and cross-origin API. Initial policy candidate:

```text
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://betaware-api.onrender.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'
```

Keep the report-only policy separate from enforcement. Build assets can include optimized font CSS and Angular runtime styles. Validate the served production bundle before tightening inline styles or blocking frames. Confirm provider TLS and HSTS handling at each origin before configuring a new HSTS policy. [Render static sites](https://render.com/docs/static-sites)

## Database recovery and rollback

Confirm that the Neon project, branch and database are the intended production resources. The database name was previously verified as a leading tab and `betaware` (HEX `096265746177617265`). Keep the four applied migrations. Capture a recovery reference and confirm the current history window before any separately approved production change. A timestamp is not an independent backup. Neon currently documents up to six hours or 1 GB of changes on Free. The effective branch window and snapshot or branch quota must be checked before relying on recovery. Document which later valid user writes would need preservation before considering point-in-time recovery. If data recovery is separately authorized, validate the restored state on an isolated branch or database first, compare counts and recent writes, and approve a reconciliation plan before any cutover. Never overwrite the live branch for an application-only rollback. [Neon plan and recovery limits](https://neon.com/docs/introduction/plans)

For an application regression, pause Auto-Deploy before changing versions. On a client-only issue, restore the previous client and smoke-test. For an API regression, restore the previous API-compatible health-check configuration before returning the API to the known good revision. Existing signed tokens can be preserved by retaining the existing signing settings. Restore provider configuration only for values changed by the release. [Release and rollback steps](stage-6-release.md)

## CI

GitHub Actions runs on PRs to main, pushes to main and manual dispatch with read-only repository permissions. Verify both jobs on the candidate SHA before any production deployment. Render **On Commit** does not wait for CI. Prefer **Off** for the controlled first Stage 6 rollout, then consider **After CI Checks Pass** if supported for both connected services and validated with a hosted run. If it is unavailable, keep manual deploy behind a verified SHA. Require backend and frontend checks on main if the GitHub plan supports it. [Render CI integration](https://render.com/docs/deploys#integrating-with-ci)
