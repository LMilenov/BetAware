# Stage 6 progress

Base: `32af0aebc721f416bc57cc37d2aa4585d2ed6ff2`. Local branch: `stage-6-production-hardening`. GitHub main was verified at `68fcc416cc4b39b85494eba2a92c26eeda94d59d`. Stage 5 was clean and preserved at `24d99f7`.

| Step | Objective and sequence | Status / next action |
|---|---|---|
| 6.1 | Audit startup, security, database, client, deployment, tests and repository against existing contracts | Completed baseline audit (2ee00e0) and reviewed dependency and version history. See [the audit](stage-6-audit.md). |
| 6.2 | Add independently testable liveness and bounded PostgreSQL readiness | Verified 4/4 against actual pipeline, isolated PostgreSQL and a local stalled socket. See health checkpoint below. |
| 6.3 | Add safe correlated error and request diagnostics | Verified 7/7 combined health and diagnostics tests. See logging checkpoint below. |
| 6.4 | Review and tighten security controls without changing JWT architecture | JWT, HTTP and CORS controls verified. Dependency and provider decisions remain open. |
| 6.5 | Verify proxy trust and endpoint rate limiting | Local gates passed. Live ingress and independent partitions remain operational follow-ups. |
| 6.6 | Harden runtime image and verify container behavior | Final Linux amd64 build and runtime rehearsal passed on Apple Silicon. |
| 6.7 | Verify serialized seed behavior and recovery without schema edits | Verified 108/108 including fresh and existing schema, rollback and concurrent defaults. |
| 6.8 | Add pinned CI with PostgreSQL and frontend verification | Backend and Frontend succeeded on hosted CI for the deployed SHA. |
| 6.9 | Review tracked artifacts and history and write portfolio and operational docs | Completed. See repository and documentation checkpoint. |
| 6.10 | Full local verification and review | Local gates passed, including Trivy and the final pre-release browser checks. |
| 6.11 | Prepare controlled release and rollback | Deployed and verified within the agreed production scope. |

The checkpoint entries below preserve the pre-release sequence. The agreed release was subsequently integrated and pushed. This completion record stays local. Use isolated PostgreSQL for migrations and release rehearsals.

## 6.2 Health checkpoint (21a8f59)

`API/Operations/PostgresReadinessCheck.cs` and `API/Program.cs` expose anonymous `/health/live` and `/health/ready`. Liveness is process-only. Readiness issues one `SELECT 1` with a three-second connection and command budget, linked request cancellation and a bounded PostgreSQL cancellation wait. The public response is only the health state. A stalled handshake test showed that the driver connection timeout must be set explicitly in addition to passing a cancellation token.

`API.Tests/HealthEndpointTests.cs`: 4/4 passed with disposable local PostgreSQL. Covered success, dependency failure, timeout, cancellation, safe response, no-store and liveness outside authentication quotas. Render configuration remains unchanged. See [Render health checks](https://render.com/docs/health-checks). Next: structured logging and error handling.

## 6.3 Logging checkpoint (ce9d6f8)

`API/Operations/ApiRequestDiagnostics.cs` and `API/Program.cs` now emit one completion event using a route template, bounded method label, status, elapsed time and trace ID. Unhandled failures emit the exception type and the same trace ID, with a generic 500 ProblemDetails. Client cancellation is recorded separately. Production suppresses raw EF and Npgsql diagnostics. Safe startup status is logged without including connection configuration.

Health and diagnostics regression tests passed 7/7, including malformed JSON, protected anonymous requests, cancellation, trace correlation and a private sentinel absent from the returned error and structured application logs. No new dependencies. Next: security and trusted proxy review.

## 6.4 and 6.5 Security and proxy checkpoint (ee8a087)

`API/Program.cs`, `API/Services/TokenService.cs`, `API/Controllers/AccountController.cs` and `API/Security/AccountRateLimiting.cs`: fail fast on invalid signing configuration, issue and accept the existing HS512 algorithm using one stable configuration per process, suppress bearer challenge details, require explicit CORS origins, add a 16 KiB account request limit and set protective API headers and no-store for controller responses. No key change, new cookie, schema change or authentication redesign. Existing 10/minute and 5/10-minute policies remain unchanged. Reject the framework's blanket forwarded-header switch, while preserving the explicit Stage 2 IP/CIDR allowlist and transport-address fallback. Forwarded scheme is not required by the current production pipeline. Render terminates TLS.

Backend passed 107/107 with isolated PostgreSQL, including JWT and account-lockout compatibility, the explicit proxy chain, spoofed headers, separate quotas, challenges and header tests. Kestrel request-size validation and final regression remain release gates. Verify Render's actual ingress and prevent automatic forwarding before altering the allowlist. Production Identity persistence and administrator membership checks still require authorized verification. See [ASP.NET Core proxy guidance](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/proxy-load-balancer?view=aspnetcore-10.0). Next: Docker hardening.

## 6.7 Seeder checkpoint (1172157)

`API/Data/InvestmentScenarioSeeder.cs` uses one PostgreSQL Read Committed transaction and a database-scoped transaction advisory lock for cooperating startup instances. One name query and one save follow the lock. A five-second lock timeout bounds contention, and rollback releases the lock. Existing rows, including custom configurations, retain their prior values. Ordinary writes have no new retry behavior. An unavailable or incompatible database fails startup with a safe diagnostic so a later process start can retry; automatic migrations remain off.

`API.Tests/InvestmentAllocationTests.cs` exercises concurrent seeding with two independent PostgreSQL contexts. Full backend passed 108/108, including both existing isolated migration tests, existing administrator concurrency/rollback tests and the new concurrency case. No new migrations. Next: CI and validated recovery instructions.

## 6.10 HTTP boundary regression checkpoint (2dec96b)

Real Kestrel rejected an oversized account request, but the diagnostic middleware initially mapped that rejection to 500. `ApiRequestDiagnostics` now preserves the selected 4xx status without returning internal details. A malformed PostgreSQL probe configuration also returns safe 503 rather than 500. Added regressions in `API.Tests/ApiRequestDiagnosticsTests.cs` and `API.Tests/HealthEndpointTests.cs`. Backend passed 110/110 including isolated PostgreSQL migrations, and Release publish succeeded. Next: final container, browser and release checks.

## 6.9 Repository and documentation checkpoint (5bd1ebd)

`README.md`, `docs/architecture.md`, `docs/production-runbook.md` and `PROJECT_CONTEXT.md` now describe the actual repository, tested startup, ownership, business contracts and deployment boundaries. Removed three Finder metadata files from Git tracking while retaining local copies and added a matching ignore rule. A location-only heuristic review inspected 408 historical text objects for common key, provider-token, URL credential and literal JSON-secret shapes and returned no candidates. It did not establish the absence of all secrets. No history or existing branches changed. Next: final engineering and release records.

## 6.4 Dependency checkpoint (30bb21b)

NuGet reported no direct or transitive advisories. npm initially identified 20 affected package entries (one critical, six high and 13 moderate). Compatible lock updates and two scoped overrides for the Angular builder use Vite 7.3.8 and undici 7.30.1, the versions selected in the newer upstream 21.2.31 builder. Coordinated package upgrades hit existing peer resolution conflicts. No forced resolution or Angular runtime changes. The remaining 11 toolchain entries are assessed in the engineering record, including high-severity tar advisories. npm's production-only audit reported zero affected entries. Angular passed 113/113, production build and 43/43 in each of four timezones with the final lockfile. Next: review compatible upstream fixes when available and keep the development server local.

## 6.8 CI checkpoint (19df355)

`.github/workflows/ci.yml` defines two read-only jobs for main and PRs, plus manual dispatch. The three official Actions are pinned to verified release commit SHAs. The backend uses PostgreSQL 17 in an ephemeral job service. The frontend uses Node 24, the npm lockfile and timezone checks for UTC, Europe/Sofia, New York and Tokyo. YAML was parsed locally and equivalent build, test, publish and model commands passed. Hosted CI has no run yet because publishing requires separate approval. Render currently deploys On Commit. Use manual deploy for the first release and consider CI-gated Auto-Deploy after verifying provider capability and the first hosted result. Next: finalize release criteria.

## 6.6 Docker checkpoint (ef29c59)

`Dockerfile` and `.dockerignore` restrict the build context to API sources and exclude local secrets and outputs. The final Linux amd64 image built and ran on Apple Silicon through Docker Desktop emulation. UID 1654, `dotnet` PID 1 and a non-default PORT were verified. With a private disposable PostgreSQL container, registration, JWT login, protected API, liveness and readiness worked. Stopping PostgreSQL left liveness at 200 and readiness at 503. SIGTERM reached .NET and exited 0. No production service was accessed. Scan status is recorded in the engineering report. Next: release documentation.

## Final verification and continuation

Verified code candidate: `ef29c59597b3f44734011f77aab87a2bef970f99`. Both Debug and Release builds passed without warnings, backend 110/110 including both isolated migration cases, Angular 113/113, 43/43 in each of four timezones, Release publish, Angular production build and no pending EF model changes. The final image and real Kestrel/PostgreSQL/Chrome journeys passed. At 768 px the existing Transactions page is 824 px wide in both the baseline and current client. The date controls fit. Reviewed representative screenshots using only synthetic data. Docker Scout required sign-in at this historical checkpoint. The final Trivy scan below supersedes that limitation. See [engineering results](stage-6-engineering.md) and [the controlled release plan](stage-6-release.md).

No production services, data or settings were accessed or changed. Next authorized action is review of the proposed release strategy. Hosted CI and production checks remain open.

## Final pre-release closure

`7b8cc9b35e9d7b6f1c31f842a979112988bd55ef` is the final verified application revision. The isolated Transactions CSS correction changed the 768 px document from 824 px to the 753 px available width after scrollbars. Browser checks passed at 390, 768, 820, 1024 and 1440 px, including accessible scrollable table columns. The Angular production bundle passed the enforcing CSP rehearsal with no main-tab violations.

The full backend passed 110/110 including PostgreSQL and both migration cases. Angular passed 113/113 and 43/43 in each of four timezones. Debug/Release, publish, EF model check and production build passed. The clean Linux amd64 Docker build and matching runtime rehearsal passed. Aqua Security Trivy 0.77.0 scanned image index `sha256:903a9215cb80671c1dcfb7f8a1690101b588d77cc4b14d1f31b5e123e491de72`, and reported 35 medium and 5 low Ubuntu findings, with no fixed versions reported. npm repeated 11 development-tool entries and zero production entries. See the [engineering results](stage-6-engineering.md) for advisories and revision provenance.

The [runbook](production-runbook.md) has exact static-site header values and safe operator-only proxy and Identity procedures. The [release plan](stage-6-release.md) records the exact approval and CI gates. No merge, push or production operation was performed.

## Stage 6 CI release checkpoint

CI correction `a00ba91` moves `BETAWARE_TEST_POSTGRES_PORT` into the environment of the Backend test and EF model steps. The original job-level context was invalid. The dynamically mapped PostgreSQL port uses the string property `job.services.postgres.ports['5432']`. Official actionlint 1.7.12 reproduced the original context error and passed the corrected workflow. All run blocks passed Bash syntax checks. The local Backend run against disposable PostgreSQL passed 110/110 with zero skipped, including both migration cases and persisted Identity integration. Debug and Release builds passed without warnings, Release publish succeeded, and EF Core found no pending model changes. Application code remains at `7b8cc9b`.

The owner approved automatic Render deployment after successful CI checks and reported that both services are configured for it. The production startup compatibility gate and hosted CI results must be confirmed separately before recording release completion. Existing dependency advisories and production verification follow-ups remain recorded.

## Production closeout

Stage 6 and the six-stage roadmap are complete within the agreed scope. Both Render services are Live at `c3d5d34688034e197bcb0216763d01d63b35f514` and the hosted Backend and Frontend jobs succeeded. The owner confirmed 20/21 production smoke checks with zero failures and 9/9 checks after CSP enforcement. Public response verification confirmed the exact enforcing policy and the handler hash. The [release record](stage-6-release.md#production-completion-record) preserves the Angular manual deploy evidence, accepted verification gaps and remaining operational work.
