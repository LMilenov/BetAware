# Stage 6 progress

Base: `32af0aebc721f416bc57cc37d2aa4585d2ed6ff2`. Local branch: `stage-6-production-hardening`. GitHub main was verified at `68fcc416cc4b39b85494eba2a92c26eeda94d59d`. Stage 5 was clean and preserved at `24d99f7`.

| Step | Objective and sequence | Status / next action |
|---|---|---|
| 6.1 | Audit startup, security, database, client, deployment, tests and repository against existing contracts | Baseline findings recorded in [the audit](stage-6-audit.md). Continue dependency and history verification before release. |
| 6.2 | Add independently testable liveness and bounded PostgreSQL readiness | Verified 4/4 against actual pipeline, isolated PostgreSQL and a local stalled socket. See health checkpoint below. |
| 6.3 | Add safe correlated error and request diagnostics | Verified 7/7 combined health and diagnostics tests. See logging checkpoint below. |
| 6.4 | Review and tighten security controls without changing JWT architecture | Pending. Resolve compatible dependency fixes and document provider-specific decisions. |
| 6.5 | Verify proxy trust and endpoint rate limiting | Pending. Reuse local trust tests and preserve production allowlist default. |
| 6.6 | Harden runtime image and verify container behavior | Pending. Verify container engine access and target architecture. |
| 6.7 | Verify serialized seed behavior and recovery without schema edits | Pending. Run isolated startup and migration tests. |
| 6.8 | Add pinned CI with PostgreSQL and frontend verification | Pending. Validate equivalent local commands. |
| 6.9 | Review tracked artifacts and history and write portfolio and operational docs | Pending. Keep Stage 1–5 records. |
| 6.10 | Full local verification and review | Pending. Debug, Release, publish, Docker, dependency scans, browser journeys and timezones. |
| 6.11 | Prepare controlled release and rollback | Pending. Record exact candidate and production gates. |

Keep production data, infrastructure configuration, main and the Stage 5 branch untouched. Use isolated PostgreSQL for migrations and release rehearsals. Do not push. Record source commits in subsequent checkpoints.

## 6.2 Health checkpoint (21a8f59)

`API/Operations/PostgresReadinessCheck.cs` and `API/Program.cs` expose anonymous `/health/live` and `/health/ready`. Liveness is process-only. Readiness issues one `SELECT 1` with a three-second connection and command budget, linked request cancellation and a bounded PostgreSQL cancellation wait. The public response is only the health state. A stalled handshake test showed that the driver connection timeout must be set explicitly in addition to passing a cancellation token.

`API.Tests/HealthEndpointTests.cs`: 4/4 passed with disposable local PostgreSQL. Covered success, dependency failure, timeout, cancellation, safe response, no-store and liveness outside authentication quotas. Render configuration remains unchanged. See [Render health checks](https://render.com/docs/health-checks). Next: structured logging and error handling.

## 6.3 Logging checkpoint

`API/Operations/ApiRequestDiagnostics.cs` and `API/Program.cs` now emit one completion event using a route template, bounded method label, status, elapsed time and trace ID. Unhandled failures emit the exception type and the same trace ID, with a generic 500 ProblemDetails. Client cancellation is recorded separately. Production suppresses raw EF and Npgsql diagnostics. Safe startup status is logged without including connection configuration.

Health and diagnostics regression tests passed 7/7, including malformed JSON, protected anonymous requests, cancellation, trace correlation and a private sentinel absent from the returned error and structured application logs. No new dependencies. Next: security and trusted proxy review.
