# Stage 6 engineering verification

Baseline: `32af0aebc721f416bc57cc37d2aa4585d2ed6ff2`. Review the [baseline audit](stage-6-audit.md), [implementation checkpoints](stage-6-progress.md), [architecture](architecture.md) and [operational runbook](production-runbook.md) together.

## Local verification

| Gate | Result |
|---|---|
| .NET restore, Debug and Release builds | Passed. Both builds reported zero warnings and errors. |
| .NET integration and regression | 110/110, zero skips. Used disposable local PostgreSQL 17 for the existing migrations, Identity/Admin integration, concurrent default seeding and application endpoints. |
| EF and Release | Release publish passed. EF Core reported no differences from the latest migration. No migration or permanent index added. |
| Angular | Clean npm installation and 113/113 tests. Production build passed. |
| Timezone tests | 43/43 in each of UTC, Europe/Sofia, America/New_York and Asia/Tokyo. |
| Real API and database | Registration, login, anonymous 401, Admin 403/authorized catalog write, 413 request limit, filtered pages, Dashboard at 24 months and 400 for 25, Alternatives exact EUR, protected data and safe 500 on a locally isolated outage. |
| Browser | Chrome with disposable accounts and PostgreSQL. Registration, login, protected route, CRUD, date/category filters, Previous/Next, charts, six icon mappings, single catalog GET, investment cards and cross-tab logout. Captured desktop 1440 × 1000, tablet 768 × 1024 and mobile-width 390 × 844 scenarios. |
| Docker | Finishing Linux amd64 image built and ran under Apple Silicon emulation. UID 1654, PID 1, non-default PORT, authentication, healthy and degraded probes, and graceful SIGTERM exit 0 verified. |
| CI | Workflow YAML parsed locally, official action SHAs checked, and equivalent CI commands passed. Hosted CI has no run yet. |
| Diff and scope | No change to migrations, model, Angular sources, backend NuGet manifest, deployment configuration or Stage 5 baseline. Whitespace checks passed for the full diff with CRLF preserved. |

## Security and operational decisions

- HS512 is pinned without rotating valid signing material or changing JWT claims. An incompatible configuration now fails startup before seeders. The existing lockout, role checks and user-scoped financial queries retain passing regressions. LocalStorage, registration-based enumeration and deliberate lockouts remain architectural or product limitations. The account body limit prevents oversized submissions. Real API tests verified 413 without exception details.
- Production API request logs use route templates, status, duration and a trace ID. Unhandled 500 responses share that trace ID without returning exception details. Client cancellations are separate. EF Core and Npgsql provider logging are suppressed in production. Startup reports a safe failure and exits nonzero instead of applying migrations or hiding a database problem.
- Default investment seeding uses one transaction with a bounded advisory lock and leaves existing rows alone. This coordinates versions that implement the same lock. Avoid running two first-time initializers of different application versions against an empty database. Existing Admin bootstrap remains disabled by default and has independent, already tested transaction behavior. No blanket write retries or Alternatives seeding.
- HTTP controller responses now use no-store, with nosniff and no-referrer on application responses. Deployment-provider TLS, HSTS, static-site headers and CSP remain unverified. The runbook gives a browser-validation candidate for static-site headers and CSP. No cloud edits were made.
- The Stage 2 sliding windows remain 10 per minute for Login and 5 per 10 minutes for Register, with independent partitions and zero queue. Local trusted/untrusted and multi-hop proxy tests passed. A shared transport proxy may still share quotas. Establish actual Render ingress and confirm out-of-band before adding any addresses. No rate-limiting policy was added to health or financial endpoints.
- No current flow relies on durable Data Protection keys. JWT signing remains independent. Future cookie auth, password-reset links or other protected token providers require a separate key-storage decision.
- The legacy transaction list and cumulative financial limits documented in earlier stages remain. No change to dates, business rules, catalog data, dashboard scope, or currency. Permanent index remains deferred.

## Dependency and repository review

NuGet's direct and transitive scan reported no entries. npm production-only audit reported zero affected entries. The full npm tree decreased from 20 affected package entries (1 critical, 6 high, 13 moderate) to 11 (1 high, 10 moderate). Remaining entries are development-only paths through Angular CLI tooling, including tar, glob and package-management transitive dependencies. The higher-severity archive advisories are relevant to tooling that extracts untrusted packages. The deployment builds a static bundle from the committed lockfile and doesn't run that tooling as a production service. Keep CI limited to reviewed dependencies, keep the dev server local, and revisit a compatible upstream fix. Upgrading tar across the declared major range or forcing peer resolution was deferred. Vite and undici overrides match versions used by the newer upstream Angular builder and should be removed after a compatible builder upgrade.

Docker Scout could inspect the local image command but refused to return CVEs without Docker authentication. No authenticated scan was performed. Verify the exact image with an authorized scanner in the release preflight.

Three tracked Finder metadata files were removed from Git tracking. A targeted location-only history review checked 408 historical text objects and found no candidates of the searched shapes. This is a bounded heuristic, not evidence that every possible secret is absent. No live credentials or real user data were used.

## Known findings

- **Medium, production verification pending:** trusted Render ingress, live per-client quota behavior, real PostgreSQL-backed production lockout and membership/configuration verification. Local trusted proxy and persisted Identity checks passed.
- **Low, existing:** at emulated 768 px the Transactions document scrolls to 824 px. Date controls fit. Chrome reproduced the same width against the original Stage 5 client with its original lockfile. No frontend source changes were introduced for Stage 6. This is a separate responsive follow-up.
- **Low, verification limit:** Chrome viewport emulation does not cover a physical mobile device, and private provider dashboards and production logs were not queried. Checking the release in Render and GitHub remains mandatory.
