# Stage 6 engineering verification

Baseline: `32af0aebc721f416bc57cc37d2aa4585d2ed6ff2`. Review the [baseline audit](stage-6-audit.md), [implementation checkpoints](stage-6-progress.md), [architecture](architecture.md) and [operational runbook](production-runbook.md) together.

## Final local verification on `7b8cc9b`

| Gate | Result |
|---|---|
| .NET restore, Debug and Release builds | Passed. Both builds reported zero warnings and errors. |
| .NET integration and regression | 110/110, zero skips. Used disposable local PostgreSQL 17 for the existing migrations, Identity/Admin integration, concurrent default seeding and application endpoints. |
| EF and Release | Release publish passed. EF Core reported no differences from the latest migration. No migration or permanent index added. |
| Angular | Clean npm installation and 113/113 tests. Production build passed. |
| Timezone tests | 43/43 in each of UTC, Europe/Sofia, America/New_York and Asia/Tokyo. |
| Real API and database | Registration, login, anonymous 401, Admin 403/authorized catalog write, 413 request limit, filtered pages, Dashboard at 24 months and 400 for 25, Alternatives exact EUR, protected data and safe 500 on a locally isolated outage. |
| Browser | Chrome with disposable accounts and PostgreSQL. Registration, login, protected route, CRUD, date/category filters, Previous/Next, charts, six icon mappings, single catalog GET, investment cards and cross-tab logout. Ran the unmodified Angular production bundle with enforcing CSP and the production API hostname mapped to a loopback TLS gateway. Verified 390, 768, 820, 1024 and 1440 px. |
| Docker | Final Linux amd64 image built and ran under Apple Silicon emulation. UID 1654, PID 1, non-default PORT, authentication, healthy and degraded probes, and graceful SIGTERM exit 0 verified. |
| CI | Workflow YAML parsed locally, official action SHAs checked, and equivalent CI commands passed. Hosted CI was verified separately on the integrated release. |
| Diff and scope | No change to migrations, model, backend NuGet manifest or deployment configuration. The pre-release Angular source change is limited to the approved Transactions CSS fix. Whitespace checks passed for the full diff with CRLF preserved. |

## Security and operational decisions

- HS512 is pinned without rotating valid signing material or changing JWT claims. An incompatible configuration now fails startup before seeders. The existing lockout, role checks and user-scoped financial queries retain passing regressions. LocalStorage, registration-based enumeration and deliberate lockouts remain architectural or product limitations. The account body limit prevents oversized submissions. Real API tests verified 413 without exception details.
- Production API request logs use route templates, status, duration and a trace ID. Unhandled 500 responses share that trace ID without returning exception details. Client cancellations are separate. EF Core and Npgsql provider logging are suppressed in production. Startup reports a safe failure and exits nonzero instead of applying migrations or hiding a database problem.
- Default investment seeding uses one transaction with a bounded advisory lock and leaves existing rows alone. This coordinates versions that implement the same lock. Avoid running two first-time initializers of different application versions against an empty database. Existing Admin bootstrap remains disabled by default and has independent, already tested transaction behavior. No blanket write retries or Alternatives seeding.
- HTTP controller responses now use no-store, with nosniff and no-referrer on application responses. The static-site headers and CSP in the runbook were exercised locally under enforcement. Deployment-provider TLS, HSTS and actual Render bundle/header compatibility require live verification. No cloud edits were made.
- The Stage 2 sliding windows remain 10 per minute for Login and 5 per 10 minutes for Register, with independent partitions and zero queue. Local trusted/untrusted and multi-hop proxy tests passed. A shared transport proxy may still share quotas. Establish actual Render ingress and confirm out-of-band before adding any addresses. No rate-limiting policy was added to health or financial endpoints.
- No current flow relies on durable Data Protection keys. JWT signing remains independent. Future cookie auth, password-reset links or other protected token providers require a separate key-storage decision.
- The legacy transaction list and cumulative financial limits documented in earlier stages remain. No change to dates, business rules, catalog data, dashboard scope, or currency. Permanent index remains deferred.

## Dependency and repository review

NuGet's direct and transitive scan reported no entries. npm production-only audit reported zero affected entries. The full npm tree decreased from 20 affected package entries (1 critical, 6 high, 13 moderate) to 11 (1 high, 10 moderate). Remaining entries are development-only paths through Angular CLI tooling, including tar, glob and package-management transitive dependencies. The higher-severity archive advisories are relevant to tooling that extracts untrusted packages. The deployment builds a static bundle from the committed lockfile and doesn't run that tooling as a production service. Keep CI limited to reviewed dependencies, keep the dev server local, and revisit a compatible upstream fix. Upgrading tar across the declared major range or forcing peer resolution was deferred. Vite and undici overrides match versions used by the newer upstream Angular builder and should be removed after a compatible builder upgrade.

The container scan was completed with official Trivy, without Docker Hub sign-in. See scan evidence below.

Three tracked Finder metadata files were removed from Git tracking. A targeted location-only history review checked 408 historical text objects and found no candidates of the searched shapes. This is a bounded heuristic, not evidence that every possible secret is absent. No live credentials or real user data were used.

## Known findings

- **Medium, production verification pending:** trusted Render ingress, live per-client quota behavior, real PostgreSQL-backed production lockout and membership/configuration verification. Local trusted proxy and persisted Identity checks passed.
- **Low, resolved:** the Transactions heading wraps within its content width at tablet sizes. Browser checks cover five viewport widths and scrollable table actions.
- **Low, verification limit:** Chrome viewport emulation does not cover a physical mobile device, and private provider dashboards and production logs were not queried. The owner confirmed Render deployment and GitHub status was independently checked for the release SHA.

## Revision provenance

- Initial Stage 6 full backend and browser E2E were launched at `30bb21b4a9686035712db0a8ceadd55e5c9b71f7` with unrelated Docker/context edits and an untracked CI workflow. API, API.Tests and the Angular inputs matched `ef29c59`.
- The initial final Docker build used the working tree at `19df3553f3a3671ad7be114b16895a2bac272a66` plus the Dockerfile and dockerignore committed in `ef29c59`. The built Linux amd64 manifest was `sha256:005378ae91395edce66515f86b5c265e26de7e134dd6604344c3831dfad9809b`. Commit `2dec96b` already contains the HTTP 413 correction, and is an ancestor of all three recorded revisions. No backend sources or tests changed after it.
- Repeated all requested suites, Docker build/scan/runtime and E2E from clean application revision `7b8cc9b35e9d7b6f1c31f842a979112988bd55ef`. BuildKit provenance records that SHA. The later closeout commit only changes documentation.

## Linux amd64 image scan

Aqua Security Trivy **0.77.0** was downloaded from the official release and checked against its published SHA-256. The vulnerability DB was updated **2026-12-02 07:01:58 UTC**. The clean candidate was rebuilt with `docker build --pull --platform linux/amd64`. It resolved the same current Ubuntu 24.04 .NET 10 base index (`sha256:8f53668f73aeeaa7a97b2306c11c982889bbb9e2f30f2054e791ebc42658aa1c`) and .NET 10.0.15 runtime. The scanned local index ID is `sha256:903a9215cb80671c1dcfb7f8a1690101b588d77cc4b14d1f31b5e123e491de72`. Its amd64 runtime manifest matches the prior built manifest above, while its index provenance points to the new revision. [Official Trivy release](https://github.com/aquasecurity/trivy/releases/tag/v0.77.0)

| Scan scope | Critical | High | Medium | Low | Fix version reported |
|---|---:|---:|---:|---:|---:|
| Ubuntu OS packages | 0 | 0 | 35 | 5 | 0 |
| Application and shared .NET dependency manifests | 0 | 0 | 0 | 0 | 0 |

The 40 Ubuntu package findings represent 24 distinct CVEs. The scanner marked them affected and supplied no fixed package versions. Findings include glibc, GnuTLS, OpenSSL, systemd/udev libraries, util-linux and tar. Pulling the supported base resolved the same manifest, so no compatible base refresh eliminated them. Rebuild and rescan before deployment if the base digest or advisories change. The earlier Docker Scout authentication issue is closed by this scan.

## npm advisory closure

The repeated full audit reports 11 affected dependency entries (1 high, 10 moderate). Only three packages have direct advisory IDs in the audit. The other entries propagate the effect through the tree. The production-only audit reports zero entries. Paths below omit the client root.

| Package | Installed | Path below @angular/cli 21.2.31 | Reported severity |
|---|---|---|---|
| @angular/cli | 21.2.31 | CLI | Moderate |
| pacote | 21.5.1 | pacote | Moderate |
| tar | 7.5.24 | pacote → tar, or pacote → @npmcli/run-script → node-gyp → tar | High |
| glob | 13.0.7 | pacote → @npmcli/package-json or cacache → glob | Moderate |
| minimatch | 10.2.6 | glob, ignore-walk and @tufjs/models → minimatch | Moderate |
| npm-packlist | 10.0.4 | pacote → npm-packlist | Moderate |
| ignore-walk | 8.0.0 | pacote → npm-packlist → ignore-walk | Moderate |
| sigstore | 4.1.1 | pacote → sigstore | Moderate |
| @sigstore/tuf | 4.0.2 | pacote → sigstore → @sigstore/tuf | Moderate |
| tuf-js | 4.1.0 | pacote → sigstore → @sigstore/tuf → tuf-js | Moderate |
| @tufjs/models | 4.1.0 | pacote → sigstore → @sigstore/tuf → tuf-js → @tufjs/models | Moderate |

- `glob` advisories: [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c).
- `minimatch` advisories: [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4).
- `tar` advisories: [GHSA-25mm-r35j-6hgm](https://github.com/advisories/GHSA-25mm-r35j-6hgm), [GHSA-mhqm-9wj8-w7r4](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4), [GHSA-jmj2-9c5q-vw73](https://github.com/advisories/GHSA-jmj2-9c5q-vw73), [GHSA-hqgx-p3r3-2cfg](https://github.com/advisories/GHSA-hqgx-p3r3-2cfg), [GHSA-gvrf-jx37-rjv5](https://github.com/advisories/GHSA-gvrf-jx37-rjv5), [GHSA-6wwr-g865-f46r](https://github.com/advisories/GHSA-6wwr-g865-f46r), [GHSA-4pf9-5fpx-xmr6](https://github.com/advisories/GHSA-4pf9-5fpx-xmr6), [GHSA-3wwj-8j6r-q339](https://github.com/advisories/GHSA-3wwj-8j6r-q339), [GHSA-98v3-7xjr-fg83](https://github.com/advisories/GHSA-98v3-7xjr-fg83), [GHSA-wpwg-r92p-fjjh](https://github.com/advisories/GHSA-wpwg-r92p-fjjh), [GHSA-rgjp-p5j7-w36x](https://github.com/advisories/GHSA-rgjp-p5j7-w36x), [GHSA-qv2w-fc3h-pm27](https://github.com/advisories/GHSA-qv2w-fc3h-pm27), [GHSA-p96f-8xj2-g85p](https://github.com/advisories/GHSA-p96f-8xj2-g85p), [GHSA-mpg7-vg3p-wc3m](https://github.com/advisories/GHSA-mpg7-vg3p-wc3m), [GHSA-ffhw-4r4q-5cwv](https://github.com/advisories/GHSA-ffhw-4r4q-5cwv), [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp), [GHSA-72fp-85cc-g945](https://github.com/advisories/GHSA-72fp-85cc-g945).

The patched tar 8, glob 14 and minimatch 11 releases fall outside the applicable installed major lines. The latest compatible lines checked were tar 7.5.24, glob 13.0.7 and minimatch 10.2.6. Angular CLI 21.2.31 pins pacote 21.5.1. The later pacote 21.5.3 still requires tar 7 and does not resolve the tree. npm's proposed major change to resolve the propagated warnings downgrades Angular CLI to 18.2.21. No supported targeted update was identified, so this follow-up leaves the previously verified lockfile and tooling overrides unchanged.

These packages do not ship in the static application. The archive and path routines are relevant when developers or CI process unreviewed packages or filesystem content, particularly CLI package-management commands and builds with untrusted lockfile changes. The workflow installs a reviewed lockfile and invokes the Angular test/build steps with read-only permissions and no production credentials. Continue to review dependency changes and use isolated CI jobs. This exposure is documented rather than treated as risk-free.

## Transactions responsiveness and CSP

The 768 px case had a 413 px content row, while its nowrap heading row occupied 524 px. The last badge reached x=824. The table already had its own scroll container. Enabling heading wrap at the existing 900 px breakpoint retains the controls, badge and table. Chrome verified the table action column remains reachable by scrolling its own container.

| Chrome viewport | Document scroll width | Available width excluding vertical scrollbar |
|---:|---:|---:|
| 390 | 375 | 375 |
| 768 | 753 | 753 |
| 820 | 805 | 805 |
| 1024 | 1009 | 1009 |
| 1440 | 1425 | 1425 |

Chrome ran the production bundle under the exact enforcing policy in the [runbook](production-runbook.md#angular-static-site-headers), with zero main-tab CSP violations. The hashed stylesheet handler fired, the Dashboard gradient rendered, all catalog icons were present, and a Google font response succeeded. The real production API DNS name was mapped to a loopback TLS gateway for CORS, authentication and CRUD against an isolated Kestrel/PostgreSQL API. No request reached the production deployment. This verifies local Chromium compatibility. Confirm the Render-built HTML under report-only before enforcement.

## Stage 6 CI release checkpoint

CI correction `a00ba91` moves `BETAWARE_TEST_POSTGRES_PORT` into the environment of the Backend test and EF model steps. The original job-level context was invalid. The dynamically mapped PostgreSQL port uses the string property `job.services.postgres.ports['5432']`. Official actionlint 1.7.12 reproduced the original context error and passed the corrected workflow. All run blocks passed Bash syntax checks. The local Backend run against disposable PostgreSQL passed 110/110 with zero skipped, including both migration cases and persisted Identity integration. Debug and Release builds passed without warnings, Release publish succeeded, and EF Core found no pending model changes. Application code remains at `7b8cc9b`.

The owner approved automatic Render deployment after successful CI checks and reported that both services are configured for it. The production startup compatibility gate and hosted CI results must be confirmed separately before recording release completion. Existing dependency advisories and production verification follow-ups remain recorded.

## Production evidence and operational limits

The verified application revision remains `7b8cc9b35e9d7b6f1c31f842a979112988bd55ef`. The production release is `c3d5d34688034e197bcb0216763d01d63b35f514`. The [hosted Backend and Frontend jobs](https://github.com/LMilenov/BetAware/actions/runs/46888082111) succeeded. Their detailed logs returned HTTP 403, so the recorded 110/110 Backend, 113/113 Angular and 43/43 in each timezone are local counts. PostgreSQL integration and migration verification, Debug and Release builds with no warnings or errors, publish, EF model consistency, Angular production build, end-to-end flows and Linux amd64 runtime were verified locally. The container ran without root, handled the database outage probes and stopped gracefully. Actionlint also passed.

The owner confirmed production smoke 20/21 with no reported failures and enforcing CSP 9/9. Public JS/CSS matched the verified build across all 16 assets. Separate public HTTP checks confirmed the enforcing policy and recomputed the handler hash. Multi-page pagination, physical mobile date-picker behavior, actual ingress and per-client rate-limit separation, production lockout, and current Admin membership remain outside independent production verification. Angular auto-deployment remains an operational follow-up for the next legitimate release.

The local Trivy result was 0 Critical, 0 High, 35 Medium and 5 Low. The exact Render-built image was not independently scanned. The npm development audit showed one High and ten Moderate affected entries without an established compatible correction. Production-only npm and NuGet audits returned no advisories at verification time. The permanent transaction index remains deferred. Local benchmark timings do not characterize production latency. See the [production completion record](stage-6-release.md#production-completion-record).
