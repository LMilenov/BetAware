# BetAware — Project Context

## Project overview

BetAware is an existing portfolio web application that helps users understand their gambling losses and explore alternative uses for their money through educational examples and illustrative financial projections. The project history records a production deployment. Continue development in the existing application.

## Technology stack

- Backend: ASP.NET Core .NET 10 Web API.
- Frontend: Angular 21.
- Database: PostgreSQL with Entity Framework Core.
- Authentication: ASP.NET Core Identity and JWT.
- Development environment: macOS and Visual Studio Code.
- Version control: Git and GitHub.
- Containerization: Docker.

## Repository

- GitHub: https://github.com/LMilenov/BetAware
- Main branch: `main`.
- Backend directory: `API/`.
- Frontend directory: `client/`.

## Approved stage delivery workflow

BetAware is a portfolio and feedback application with limited usage. Push completed stages to `main` after the user approves the push. Verify the deployed application after each stage and record the deployment and smoke-test results. Track any explicitly deferred production verification under its approved stage.

## Production deployment

Both Render services are Live at `c3d5d34688034e197bcb0216763d01d63b35f514` per user confirmation. Both retain After CI Checks Pass. The API health check path is `/health/live`. Hosting and database details below reflect the documented deployment configuration. Production database state was not queried for this closeout.

| Component | Historical configuration |
|---|---|
| Frontend | Render Static Site at https://betaware-client.onrender.com. Root directory `client`, build command `npm ci && npm run build`, publish directory `dist/client/browser`, SPA rewrite `/*` to `/index.html`. |
| Backend | Render Web Service at https://betaware-api.onrender.com. Docker-based deployment with production CORS configured for the frontend origin. |
| Database | Neon PostgreSQL in Frankfurt. The production schema was reported as migrated during prior work. |

Keep credentials, passwords, JWT secrets, and connection string values out of this document.

## Completed functionality

The repository contains user registration and login, JWT authentication, protected Angular routes, and gambling transaction CRUD. API queries scope transactions to the authenticated user. The Dashboard provides summary, monthly, and category statistics. The responsive, dark-themed interface includes Alternatives and Investments pages.

The Alternatives API has a database-backed catalog and Admin write endpoints. The local Stage 4 implementation loads the catalog and the user's recorded losses in a single authenticated Alternatives API request. Active, valid EUR catalog records are reflected on the page.

Previous manual production testing reportedly confirmed registration, login, transaction creation, editing and deletion, Dashboard updates, Alternatives, and Investment Scenarios. These historical results do not replace future regression testing.

## Investment scenarios

| Scenario | Minimum amount | Illustrative investment increment | Illustrative annual return |
|---|---:|---:|---:|
| Emergency Savings | 10 EUR | None | 0% |
| Savings Account | 50 EUR | None | 1.5% |
| Government Bonds | 100 EUR | 100 EUR | 2.5% |
| Global ETF | 25 EUR | 25 EUR | 6% |

All returns are illustrative and carry no guarantee. The startup seeder checks for existing scenario names before inserting records.

## Last development discussion

The user confirmed Stage 6 deployment and completion of the agreed production verification scope on December 2, 2026. All six roadmap stages are complete. Ongoing operational follow-ups are recorded in the [Stage 6 completion record](docs/stage-6-release.md#production-completion-record).

## Known technical issues

The table distinguishes code findings from their potential effects. The local review did not execute builds, tests, or production checks.

| Area | Repository finding and potential impact |
|---|---|
| Login protection | Login uses the Identity lockout flow with five failed attempts and a five-minute lockout for eligible accounts. Lockout and application-level rate limiting passed local regression tests. Production proxy behavior and external protections remain unverified. |
| Admin bootstrap | Bootstrap is disabled by default. When explicitly enabled it can create the first administrator as a new account within one Serializable transaction. Existing accounts are not promoted. Production membership and configuration have not been verified. |
| JWT session | New JWTs last 60 minutes by default. Angular validates expiration and clears the local session. Tokens remain readable by JavaScript in localStorage, and logout does not revoke a copied bearer token. A 401 for a request using the current API session clears that local session. |
| Dashboard filters | The combined response uses the same filtered transactions for summary, month, category, and projection data. Date filters exclude transactions without a date. The separate Investments page retains an explicitly all-time scope. |
| Alternatives catalog rollout | The integrated local page displays an empty state when no active, valid EUR catalog records are available. The Stage 4 production preflight found an empty table. The user subsequently populated and verified the six approved records. |
| Transaction validation | Task 3.4 validates new writes. Legacy invalid values can still affect reports. Accumulated loss totals can exceed downstream numeric limits even when individual writes are valid. |
| Dates and time zones | New writes require a supported calendar date. Existing finite timestamps use their UTC day for compatibility. Their original user-selected day cannot be reconstructed if it differed. Existing PostgreSQL infinity values remain undated until corrected through a user edit. |
| Currency | Transactions and Dashboard totals are denominated in EUR. Legacy incompatible investment scenarios remain unavailable, and incompatible Alternatives products are excluded from consumer reads and calculations. Case-sensitive Task 3.1 backfill and name-only seeding can leave legacy default scenarios with different configurations. |
| Seeders and startup | Startup seeders require a reachable database with the schema already in place. Scenario seeding uses a check-then-insert sequence without a unique name index, so concurrent starts could create duplicates. |
| Automated testing | The full Angular suite compiles after the Task 3.4 Transactions test setup changes. The Stage 5 branch replaces the obsolete root app heading assertion with shell and routing coverage. Dashboard passes with its Task 3.3 test setup. No GitHub Actions workflow was found. |
| Query performance | Dashboard queries load transaction rows and aggregate in memory. Transaction listing is unpaginated. The schema snapshot has a user ID index and lacks a combined user ID and transaction date index. Measure query plans before adding indexes. |
| Docker build context | The Dockerfile uses `COPY . .` after applying Docker ignore rules. Those rules do not exclude general `.env` variants, so such files could enter the build context if present. |
| macOS artifacts | Three `.DS_Store` files are tracked, in the root, `API/`, and `API/DTOs/`. |
| Health checks and logging | The API registers no health endpoint. Logging configuration exists, while Render health check settings, log retention, and alerting remain unverified. |
| Data Protection | No explicit application-level Data Protection key persistence configuration was identified. Verify the hosting setup and whether any enabled or planned feature uses Data Protection across container restarts or instances. JWT signing uses a separately configured key. |

## Approved development roadmap

Development of unrelated new features is frozen until these stages are completed. Do not add, remove, reorder, or shorten roadmap tasks without explicit user approval. Add regression tests alongside individual fixes whenever appropriate, subject to approval. Obtain explicit approval before starting implementation of any roadmap item.

### Stage 1 — Codex Setup & Project Documentation

Status: Completed.

### Stage 2 — Security & Authentication

Status: All five implementation tasks and their regression testing are complete locally. The user confirmed that commit `85a0a21` deployed successfully to Render and that all 10 manual production smoke tests passed. The outstanding production verification items remain under Stage 6.

The final read-only review compared the five Stage 2 implementation commits with base `1ceaed7`. It identified no Critical, High, or Medium findings and no new privilege escalation path. The review used the verified backend and Angular production builds, 52 successful backend tests, and 42 successful targeted Angular authentication tests. The two Low findings are tracked under Stage 5. The user approved pushing Stage 2 to `main`.

- 2.1 Rate Limiting — local implementation and regression testing completed.
- 2.2 Identity Lockout — local implementation and regression testing completed.
- 2.3 Admin Bootstrap Security — local implementation and regression testing completed.
- 2.4 JWT Expiration — local implementation and regression testing completed.
- 2.5 Centralized HTTP 401 Handling — local implementation and regression testing completed.

### Stage 3 — Business Logic & Bug Fixes

Status: All six tasks and the final local regression review are complete. The user confirmed the production migration, deployment of both Render services at `6bc7414`, and 19/19 manual production smoke tests. Stage 3 is production-verified within the tested scope.

- 3.1 Minimum investment amounts — completed and production-verified within the tested scope.
- 3.2 Investment calculation correctness — completed and production-verified within the tested scope.
- 3.3 Dashboard filter consistency — completed and production-verified within the tested scope.
- 3.4 Transaction validation — completed and production-verified within the tested scope.
- 3.5 Dates and time zones — completed and production-verified within the tested scope.
- 3.6 Currency consistency — completed and production-verified within the tested scope.

### Stage 4 — Alternatives Integration

Status: completed and production-verified within the tested scope at `a86a605`.

- Replace static Angular catalog data
- Integrate the existing backend API
- Synchronize DTO models

### Stage 5 — Testing & Performance

Status: completed and production-verified within the scope of the user-confirmed checks at `68fcc41`. See the final verification record below.

- Backend unit tests
- Integration tests
  - Low, Stage 2 review: add a bearer-pipeline integration test that compares Admin and regular-user access to an administrative operation.
- Angular tests
  - Low, Stage 2 review: a delayed 401 can briefly redirect a tab to Login before its pending storage event restores a newer token written by another tab. The newer stored token is preserved. Add a routing regression test for that event order.
  - Known unrelated failure: the root app heading assertion (`App > should render title`). Task 3.4 corrected the Transactions service test import and the Transactions page route provider. Task 3.3 replaced the previously failing Dashboard spec with passing regression coverage.
- Database query optimization
  - Outstanding Stage 3 finding: the combined Dashboard API has no explicit maximum for a request with both start and end dates. A very wide range can generate a large number of monthly rows, including months with no transactions. Angular currently offers 3-, 6-, and 12-month presets. Proposed Stage 5 resolution, pending explicit approval: agree on a maximum supported Dashboard range, validate it server-side before querying or generating monthly rows, return a field-level HTTP 400 for requests above the limit, and test the boundary and the existing presets.
- Pagination
- Database index evaluation

### Stage 6 — Production Hardening

Status: completed and production-verified within the agreed scope at `c3d5d34`. See [production completion](docs/stage-6-release.md#production-completion-record) and [ongoing operations](docs/production-runbook.md).

- Health checks
- Logging
- Data Protection
- Docker security
- Seeder reliability
- GitHub Actions CI/CD
- Repository cleanup
- Render reverse proxy configuration and production verification for authentication rate limiting (deferred from Task 2.1, pending).
  - Forwarded headers are disabled by default in the account configuration. Before rollout, confirm the trusted Render ingress proxy IPs or CIDRs, forwarding chain length, and handling of caller-supplied X-Forwarded-For. Configure only verified values through `TrustedProxyHeaders:KnownProxies`, `TrustedProxyHeaders:KnownNetworks`, and `TrustedProxyHeaders:ForwardLimit` (defaults to one hop). Keep the blanket ASPNETCORE_FORWARDEDHEADERS_ENABLED switch off.
  - In an approved deployment, verify separate quotas from different external client IPs, rejection of spoofed forwarding headers, and Angular access to cross-origin HTTP 429 responses. No production proxy configuration has been applied.
- PostgreSQL persistence and lockout verification for existing production accounts (deferred from Task 2.2, pending).
- Verify existing production administrator membership and clean up bootstrap configuration (deferred from Task 2.3, pending). After confirming administrator access, keep bootstrap disabled and remove obsolete bootstrap credentials from production configuration.

## Current development status

- Existing application deployed to production according to the project history.
- Codex connected to the local project.
- Initial read-only technical analysis completed.
- `AGENTS.md` and `PROJECT_CONTEXT.md` established locally.
- Task 2.1 Rate Limiting: local implementation and regression testing completed. Render reverse proxy configuration and production verification are deferred to Stage 6 with user approval.
- Task 2.2 Identity Lockout: local implementation and regression testing completed. PostgreSQL persistence and lockout verification for existing production accounts are deferred to Stage 6.
- Task 2.3 Admin Bootstrap Security: local implementation and regression testing completed.
- Task 2.4 JWT Expiration: local implementation and regression testing completed.
- Task 2.5 Centralized HTTP 401 Handling: local implementation and regression testing completed.
- Task 3.1 Minimum Investment Amounts: local implementation and regression testing completed.
- Task 3.2 Investment Calculation Correctness: local implementation and regression testing completed.
- Task 3.3 Dashboard Filter Consistency: local implementation and executed regression testing completed.
- Task 3.4 Transaction Validation: local implementation and regression testing completed.
- Task 3.5 Dates and Time Zones: local implementation and regression testing completed.
- Task 3.6 Currency Consistency: local implementation and regression testing completed.
- Stage 3 deployment and production verification within the tested scope are complete for Tasks 3.1 through 3.6.
- Tasks 4.1, 4.2, and 4.3 are complete and verified locally. The final local review is complete. Deployment and production verification are complete within the user-confirmed scope recorded below.

### Task 2.1 — completed local implementation and regression testing

- Login uses a sliding window with 10 permits in one minute and 6 segments. Registration uses 5 permits in ten minutes and 10 segments. Both policies use zero queue capacity and independent partitions by normalized client IP. Rejections return HTTP 429 ProblemDetails and include Retry-After when supplied by the limiter. CORS exposes Retry-After and runs before the limiter.
- Both forms display a wait message on HTTP 429, reset loading, and allow a manual retry.
- Trusted proxy configuration is validated before application composition and database seeders. When the transport IP is absent, forwarded headers are ignored and the request uses the fallback IP partition.
- The .NET solution build, Angular production build, and local Docker image build succeeded. All 15 backend test cases and 4 targeted Angular authentication tests passed. Docker verification covered image construction and API publishing. The container was not started.
- The isolated TestServer uses the actual application middleware and route metadata, in-memory configuration without a database connection string, and a stub MVC response. It does not execute startup seeders. Tests cover invalid proxy settings, trusted CIDRs and multiple hops, an empty allowlist, missing client IP, and Retry-After with a test-only limiter that supplies metadata. Manual segment advancement verifies both policies' recovery without waiting for production windows.
- The Angular tests submit both forms again after HTTP 429. The full Angular run remains blocked by existing unrelated spec issues.

### Task 2.2 — completed local implementation and regression testing

- Identity allows lockout for new users and locks eligible accounts for five minutes after five failed attempts. Login uses SignInManager with lockout on failure and issues the existing JWT response only on success. A successful login resets the failure counter, and attempts during an active lockout do not extend it.
- Unknown email, incorrect password, and active lockout return the same HTTP 401 body. The Angular authentication contract and Task 2.1 rate limiting policies are preserved. No existing account's LockoutEnabled flag is automatically enabled.
- The initial migration and current EF snapshot already contain AccessFailedCount, LockoutEnabled, and LockoutEnd. No schema migration is required.
- The .NET solution built with zero warnings and errors. All 21 backend test cases passed, including six new account lockout tests and all 15 rate limiting cases. The new tests use the real API, Identity managers, and JWT service with an isolated in-memory user store. The host uses no production connection or startup seeders. EF database persistence and the production account state were not exercised.

### Task 2.3 — completed local implementation and regression testing

- `Admin:BootstrapEnabled` defaults to false. Disabled bootstrap does not resolve the database service or write data. Enabled bootstrap validates its settings and leaves existing administrators and ordinary accounts untouched.
- Role creation, new user creation, and membership assignment occur in one Serializable transaction. Failed Identity operations and database conflicts stop bootstrap with a sanitized error. Restarting after a concurrent success rechecks administrator membership.
- The .NET solution built with zero warnings and errors. All 36 backend test cases passed, including 15 new bootstrap cases and all 21 cases from Tasks 2.1 and 2.2. The PostgreSQL cases used disposable local PostgreSQL 17 with fresh databases created through EnsureCreated. To repeat them, set `BETAWARE_TEST_POSTGRES_PORT` to the published loopback port of a disposable PostgreSQL instance. The PostgreSQL cases are skipped when the port is absent.
- No schema migration is required. Before any approved rollout, confirm the existing production administrator's membership. Production settings, data, and access were not verified or changed.

### Task 2.4 — completed local implementation and regression testing

- `Jwt:LifetimeMinutes` defaults to 60 and accepts integer values from 1 through 1440. Invalid configuration stops application composition before database seeders. The setting affects newly issued tokens. Existing JWTs retain their original expiration. The login contract, signing configuration, and server-side validation with zero clock skew are preserved.
- Angular Auth checks the JWT structure and expiration when restoring or replacing a session, before API requests, and when returning to a visible tab. An expiration timer clears the local session, and the protected layout redirects to login. The interceptor attaches bearer tokens only to the configured API origin and path. Manual logout is synchronized across tabs through storage events.
- The backend build and Angular production build succeeded. All 52 backend cases passed, including the PostgreSQL bootstrap regressions in a disposable local container, and all 29 targeted Angular authentication cases passed. The full Angular suite remains blocked by the existing Transactions service import. With that file excluded, 31 cases passed and the three existing failures remained.
- No database schema changes are required. Frontend expiration inspection only manages the local session. The API remains responsible for authorization. XSS can still disclose a token from localStorage, and a copied token remains valid until its own expiration. Production resources were not accessed.

### Task 2.5 — completed local implementation and regression testing

- The Angular interceptor observes HTTP 401 only for requests to the configured API origin and path where it attached a bearer token. Login and registration opt out through HttpContextToken, and the original errors reach their callers. Other errors and tokenless requests do not invalidate a session. Requests are never automatically retried.
- Auth compares the captured session by object identity, cancels its expiration timer, and removes only the matching stored token. Stale and concurrent responses cannot invalidate a replacement session, even when the token strings are identical. A different token already stored by another tab is preserved and can be restored by the existing storage-event handler. AppLayout handles the redirect from protected pages.
- The backend and Angular production builds succeeded. All 52 backend cases and 42 targeted Angular authentication cases passed. The full Angular suite remains blocked by the existing Transactions service import. With that file excluded, 44 cases passed and the three existing failures remained.
- The change is limited to the local Angular session. It does not revoke JWTs on the server. Production resources were not accessed.

### Task 3.1 — completed local implementation and regression testing

- Below the minimum, the full budget remains unallocated and the API returns the shortfall. At or above it, savings allocate the full budget and increment-based scenarios allocate whole illustrative units. `PossibleUnits` remains an integer and is zero for scenarios without an increment. Both projection endpoints share the same allocation service. The compound formula, rounding, date filters, and currency handling were preserved.
- Task 3.1 originally failed the shared projection on an invalid active scenario. Task 3.2 now isolates that scenario and preserves the remaining projections and Dashboard statistics.
- Migration `20261130215148_SeparateInvestmentIncrement` adds a nullable PostgreSQL `numeric` column. It backfills the existing EUR Government Bonds and Global ETF rows by name. Minimums, rates, savings, and unrelated rows are preserved. Rollback removes the increment column and its values.
- Backend and Angular production builds succeeded. All 57 backend tests and 46 targeted Angular tests passed. Disposable PostgreSQL 17 verified migration on a fresh and existing schema, rollback, reapplication, and seeder idempotency. The full Angular suite is still blocked by the known Transactions import. With that file excluded, 48 tests passed and the three known failures remained.

#### Production sequence before Stage 3 deployment

1. Obtain explicit approval for the production migration. Confirm the target database and applied migration history, prepare a backup or recovery point, and review the SQL and the EUR rows eligible for backfill.
2. Apply the approved migration before deploying an API build that reads `InvestmentIncrement`. If pushing to main triggers an automatic API deployment, coordinate the schema step before that push or otherwise prevent the new API from starting before the schema is ready.
3. Verify the migration history, the Bonds and ETF increments, the null savings increments, and the unchanged thresholds and returns. Deploy API before the Angular build that renders the new fields, then smoke-test Investments and Dashboard.
4. If rolling back the schema, first restore a compatible API build. The Down migration drops the increment column and its values.

Task 3.1 verification used disposable local databases. The subsequent user-confirmed production application of the migration is recorded below.

### Task 3.2 — completed local implementation and regression testing

- The shared investment service compounds the allocated principal annually with decimal arithmetic for the existing 1–50 year horizon. It preserves unrounded API amounts and excludes the unallocated budget from growth. It validates annual rates in the inclusive −100% to +100% range.
- An invalid minimum, increment, rate, excessive unit count or numeric overflow marks only the affected scenario as unavailable. The API retains the scenario identity and existing numeric fields and adds `isAvailable` and nullable `presentation`. The client uses the availability flag before displaying any amounts. A safe warning records the scenario ID and reason. Database and unexpected infrastructure failures continue to propagate.
- The API formats presentation amounts to cents with midpoint rounding away from zero. Displayed profit is displayed future value minus displayed principal. Displayed unallocated amount is displayed budget minus displayed principal. Angular renders these values without doing floating-point monetary calculations. The existing scenario assumptions, allocation rules, filters, and currency handling are preserved.
- The .NET and Angular production builds succeeded. The executed regression tests passed: 58/58 backend and 48/48 targeted Angular. Two existing migration tests were excluded per the no-migrations instruction. Rerun both tests against an isolated, disposable PostgreSQL database during the final Stage 3 review: `ExistingDatabaseBackfillsDefaultsPreservesOtherRowsAndSupportsRollback` and `FreshDatabaseSeedsApprovedDefaultsIdempotently`. Regression tests used a disposable PostgreSQL instance and EnsureCreated for the current model. The known Transactions import still blocks the full Angular suite. With that file excluded, 50 tests passed and the three known failures remained.
- The EF model has no pending changes. No additional migration is required. The Task 3.1 production migration sequence above still applies. No migrations were executed and production resources were not accessed.

### Task 3.3 — completed local implementation and regression testing

- The combined Dashboard API response adds `monthlyStatistics` and `categoryStatistics`. Summary, monthly, category, and projection data all use one collection of user transactions under the existing date, type, and category filters. Projections reuse the filtered sum of losses and query only the scenario catalog. The allocation, compounding, rounding, and unavailable-scenario behavior from Tasks 3.1 and 3.2 are unchanged.
- Bounded periods return a row for each month, including zero-value months across calendar years. Requests without both dates return the months represented by their filtered records. Standalone endpoints remain available. The monthly endpoint uses the current UTC year when the year is omitted and honors explicit years in the existing range.
- Angular loads one response for each 3-, 6-, or 12-month selection, with 12 months as the default. Changing the selection cancels the previous request and clears its state. The charts share the latest response, the category chart distinguishes empty periods from periods without losses, and its counts indicate total transactions. Investments retains its all-time budget on direct and Dashboard navigation, with both entry points labeled.
- The backend and Angular production builds succeeded. The executed regression tests passed: 59/59 backend and 54/54 targeted Angular. Backend tests used isolated test infrastructure, including disposable local PostgreSQL 17 with schema creation through EnsureCreated. The previously failing Dashboard test was resolved by the Task 3.3 regression setup. A broader run excluding the malformed Transactions service spec passed 55 tests and reproduced the two remaining unrelated failures listed under Stage 5.
- The EF model has no pending changes. No additional migration is required. Preserve the Task 3.1 production migration and API-before-Angular deployment sequence. No migrations were executed for Task 3.3 and production resources were not accessed. During the final Stage 3 review, rerun `ExistingDatabaseBackfillsDefaultsPreservesOtherRowsAndSupportsRollback` and `FreshDatabaseSeedsApprovedDefaultsIdempotently` against isolated disposable PostgreSQL. Both were explicitly excluded from this run.

### Task 3.4 — completed local implementation and regression testing

- `POST /api/transactions` and `PUT /api/transactions/{id}` share the write validation rules. They require a positive amount from 0.01 to 100000.00 EUR in whole cents. JSON numbers and supported numeric strings are checked before decimal conversion. Trailing zeroes are accepted and fractional cents are rejected. The request DTOs require individual enum names, matched case-insensitively. Missing, null, combined, unknown and numeric enum representations are rejected. Response serialization and the global JSON settings are unchanged.
- The optional note accepts at most 500 UTF-16 code units before trimming. The server trims the ends and stores null for whitespace-only notes. Validation returns HTTP 400 with field-level `ValidationProblemDetails`. Success responses, ownership checks and controlled fields retain their existing behavior. Angular checks the original monetary input, displays errors by field, preserves submitted values after rejection and allows correction and resubmission.
- The backend and Angular production builds succeeded. Results were 61/61 backend, 6/6 targeted Angular, and 61/62 full Angular tests. Both previous Transactions test issues were resolved. The known root app heading assertion remains the only failure. Backend integration tests used the actual HTTP endpoints and isolated disposable PostgreSQL 17 with `EnsureCreated`.
- The EF model has no pending changes and no additional migration is required. No migrations or changes to existing application records were executed. Preserve the Task 3.1 production migration sequence. Rerun the excluded `ExistingDatabaseBackfillsDefaultsPreservesOtherRowsAndSupportsRollback` and `FreshDatabaseSeedsApprovedDefaultsIdempotently` tests against isolated PostgreSQL during the final Stage 3 review.
- Legacy invalid transactions can still distort totals, grouping and investment budgets. The per-transaction limit does not cap cumulative totals, which can still exceed decimal aggregate or Alternatives quantity limits. Transaction dates, currency handling, Alternatives calculations and the completed investment, Dashboard and security rules are unchanged. The missing transaction date case remains under Task 3.5.

### Task 3.5 — completed local implementation and regression testing

- Transaction POST and PUT require a calendar `transactionDate` in `YYYY-MM-DD` form. They also accept the exact compatible noon UTC forms `YYYY-MM-DDT12:00:00Z` and `YYYY-MM-DDT12:00:00.000Z`. The latter is the actual serialization of the previous Angular client. Arbitrary timestamps, offsets, impossible, missing, sentinel and future dates return field-level HTTP 400. Date validation uses the server clock in the supplied IANA `timeZone`, with UTC fallback for omitted values. An explicitly invalid zone is rejected. The zone never changes the selected date.
- The database still stores newly selected days at noon UTC in the existing column. A same-day edit preserves the original stored timestamp. `CreatedAt` and `UpdatedAt` remain server-controlled UTC instants. GET responses retain `transactionDate` and add `transactionDay`. Existing finite timestamps use their UTC day. Both PostgreSQL infinity values return a null `transactionDay` and display as Date unavailable until the user supplies a valid date in the edit form.
- Transaction listing, Dashboard and Categories use the same validated calendar boundaries. The selected end day is included and reversed or unsupported ranges return HTTP 400. Monthly statistics exclude undated records, retain zero-value months and honor the UTC default or supplied year. Unfiltered totals keep undated records. The combined Dashboard response exposes `undatedTransactions`, and the all-time Investments page explains the difference when applicable. Angular shares the browser calendar helper between Transactions and Dashboard and displays and sorts the canonical day directly.
- Backend and Angular production builds succeeded. Results were 64/64 executed backend tests, 29/29 targeted Angular tests separately in each of UTC, Europe/Sofia, America/New_York and Asia/Tokyo, and 73/74 full Angular tests. The sole failure was the known App title assertion under Stage 5. Backend tests used isolated infrastructure, including disposable PostgreSQL 17 with `EnsureCreated`. The date suite exercised a New York API process and Tokyo PostgreSQL sessions.
- The EF model has no pending changes. No schema migration or existing-record backfill is required. Preserve the Task 3.1 production migration sequence and deploy the compatible API before Angular. No migrations were executed and production resources were not accessed. Rerun the excluded `ExistingDatabaseBackfillsDefaultsPreservesOtherRowsAndSupportsRollback` and `FreshDatabaseSeedsApprovedDefaultsIdempotently` tests against isolated PostgreSQL during the final Stage 3 review. The previous transaction validation, currency, security, and investment rules remain in place.

### Task 3.6 — completed local implementation and regression testing

- EUR is the only supported application currency. Transaction writes and administrative Alternatives writes accept omitted currency or an explicit EUR code, case-insensitively and after trimming. Explicit null, blank, malformed and unsupported values return a field-level HTTP 400. Transaction storage remains implicitly EUR. New Alternatives records store canonical EUR. An update to a compatible existing product preserves its stored currency spelling.
- Transaction, Dashboard summary, monthly and category responses and supported Alternatives responses identify EUR with additive currency fields. Investment projections expose `budgetCurrency` separately from the scenario currency. The service marks incompatible scenarios unavailable with null presentation before calculating any allocation. The original codes and identities of incompatible scenarios are preserved. Supported scenario codes are presented as EUR without rewriting catalogue rows.
- Alternatives list and detail exclude incompatible products from consumer reads. Only supported products participate in maximum price filtering and purchase calculations. Incompatible details return HTTP 404. Administrative PUT to an incompatible existing product with an otherwise valid request returns HTTP 409, including when currency is omitted. Admin authorization and DELETE behavior are preserved.
- Angular uses shared EUR formatting across Transactions, Dashboard, Investments and the existing static Alternatives page. Investment amounts keep the exact display strings from the API, while incompatible cards show an unavailable state. There is no conversion or new Alternatives API integration. The approved allocation, rounding, date, filtering, and security rules remain in place.
- The backend and Angular production builds succeeded. Results were 67/67 executed backend tests, 27/27 targeted Angular tests and 81/82 full Angular tests. The known App title assertion under Stage 5 was the sole failure. Backend integration tests used actual endpoints and disposable local PostgreSQL 17 with `EnsureCreated`. The EF model has no pending changes and no additional migration is required.
- Task 3.1 backfill matches the exact stored code `EUR`. A legacy `eur` Government Bonds or Global ETF row can therefore remain without its increment even though Task 3.6 reads it as EUR. A missing increment still means threshold-only allocation. The seeder matches names regardless of currency, so an incompatible or misconfigured row can also prevent insertion of the standard scenario with that name. Regression tests reproduce the lowercase case in an isolated database. No increments were inferred and existing data and migrations were preserved.
- Before the approved Stage 3 production migration, perform a read-only inventory of investment and Alternatives currency codes, including case and whitespace variants, blank or malformed codes and unsupported records. Compare default scenario names, duplicates, activation, minimums and rates against the approved configuration. Identify exactly which Government Bonds and Global ETF rows qualify for the backfill. Inspect current increments if the column already exists, and verify expected values after the approved migration. If a mismatch is found, propose a separately approved correction limited to verified rows. The Task 3.1 production migration and deployment sequence remains in effect.
- No migration or production access occurred. Rerun the excluded `ExistingDatabaseBackfillsDefaultsPreservesOtherRowsAndSupportsRollback` and `FreshDatabaseSeedsApprovedDefaultsIdempotently` tests against isolated PostgreSQL during the final Stage 3 review.

### Final Stage 3 review

- The combined review covers the six Stage 3 commits from base `85a0a21` through `822a8fb`. The outgoing changes cover the approved investment allocation and decimal calculations, Dashboard filtering, transaction validation, calendar dates, EUR consistency, regression tests, and documentation. Stage 2 security policies remain in place and Angular Alternatives still uses its static catalog. Task 3.1 is the only Stage 3 schema migration.
- Final local results: backend 69/69, including both previously excluded migration tests against disposable PostgreSQL. `ExistingDatabaseBackfillsDefaultsPreservesOtherRowsAndSupportsRollback` and `FreshDatabaseSeedsApprovedDefaultsIdempotently` cover an existing schema, fresh setup, exact backfill, unrelated data preservation, rollback and reapplication, and seeder idempotency. Full Angular suite: 81/82. The only failure is the existing App title assertion tracked under Stage 5. Timezone-sensitive Angular suite: 32/32 in each of UTC, Europe/Sofia, America/New_York, and Asia/Tokyo.
- Remaining limitations include the case-sensitive EUR backfill, name-only scenario seeding and its concurrency risk, UTC-day interpretation of historical timestamps, aggregate risks from legacy invalid transactions or cumulative totals, and the known Angular assertion. Alternatives currency and price filtering now occur after loading the candidate records. Consider query-side filtering as part of the existing Stage 5 query optimization task. Keep the existing Stage 5 and Stage 6 follow-ups. Any correction to existing catalog records requires separate approval.

### Stage 3 production preflight and migration — user-confirmed

- Neon project `betaware-production`, branch `production`, PostgreSQL 17.12. The database name begins with one tab character followed by `betaware` (UTF-8 hex `096265746177617265`). The first migration attempt was rejected by the database-name precondition and rolled back. The successful attempt checked `current_database()` against `chr(9) || 'betaware'`. Preserve the exact name when selecting or verifying this database.
- Preflight confirmed the three previous migrations (`20260901185313_InitialCreate`, `20260909151022_AddAlternatives`, and `20260913143350_AddInvestmentScenarios`), absence of `InvestmentIncrement`, and all four active, canonical EUR scenarios with the approved minimums and rates and no duplicate names. Alternatives was empty. All 18 transactions passed aggregate integrity checks for amount, cent precision, enums, dates, note length, and cumulative limits.
- Migration `20261130215148_SeparateInvestmentIncrement` was applied successfully. Verification confirmed all four EF Core migration history entries and a nullable `numeric` column. Emergency Savings and Savings Account have `NULL` increments, Government Bonds has `100`, and Global ETF has `25`. All 18 existing transactions were preserved.
- Recorded Neon recovery point: `2026-12-01 10:32:04.212841 UTC`, subject to the six-hour recovery window. Confirm current availability before relying on it. If schema rollback is needed, restore a compatible API first. The Down migration removes the increment column and its values. Account for subsequent user data before restoring an entire database branch.
- Before Stage 3 deployment, both Render services used `main` and were Live at `85a0a21`, with Auto-Deploy disabled while the migration was applied and verified.

### Stage 3 production deployment and verification — user-confirmed

- GitHub `main`, the Render API service, and the Render Angular site were confirmed at `6bc7414`. Both Render services are Live.
- The production migration `20261130215148_SeparateInvestmentIncrement` was verified. After the new API started, all four investment scenarios retained the expected minimums, increments, and illustrative annual returns documented above.
- All 19 manual production smoke tests passed (19/19). Tasks 3.1 through 3.6 are complete and production-verified within that tested scope.
- Auto-Deploy was restored to On Commit on both Render services. The Dashboard date-range finding and existing Stage 5 and Stage 6 follow-ups remain open.

### Task 4.1 — Angular catalog presentation completed locally

- Approved Stage 4 decisions: preserve the 4.1 → 4.2 → 4.3 order and deploy the three tasks together after the final review. Add `GET /api/alternatives/catalog` in Task 4.3. Preserve the six examples and populate the production catalog once through the existing Admin API only after explicit review and approval of the exact records. Investigate and resolve integer overflow and invalid quantities in Task 4.2. No EF Core migration is expected under this approach.
- `Alternatives` renders the typed `AlternativesCatalog` and `AlternativeCard` presentation models. Cards receive their quantities. The existing responsive grid, EUR formatting, illustrative pricing disclaimer, loading state, and authentication and error behavior are preserved. Missing descriptions are omitted, missing icons get a decorative neutral marker, and missing units use “item” or “items”. An empty catalog and zero recorded losses have separate messages.
- `LocalAlternativesCatalog` keeps Task 4.1 functional by loading all-time losses through `Dashboard.getDashboard(1)` and applying the existing quantity calculation to the six unchanged local entries. Task 4.2 removed the adapter, its local entries, and the client-side quantity calculation when the Alternatives API replaced them. The final API DTO contract and combined catalog endpoint are reserved for Task 4.3.
- Acceptance criteria met: source-independent card rendering, supplied quantities, optional field handling, distinct empty and zero-loss states, and preservation of the intermediate examples. At the Task 4.1 checkpoint the remaining dependencies were removal of static runtime data, API-backed quantities, final DTO alignment, and joint deployment. No catalog data was written to a database.
- Verification: 8/8 Alternatives tests, 88/89 full Angular tests, and a successful Angular production build. Seven net passing tests were added compared with the Stage 3 baseline of 81/82. The existing `App > should render title` assertion is the only full-suite failure and remains tracked under Stage 5. `git diff --check` passed.

#### Preserved catalog entries for later review

The original Angular catalog did not specify categories. The entries below retain the original titles, EUR prices, descriptions, icons, and units. Review categories and the exact records separately before production population.

| Title | Category | Price | Description | Icon | Unit |
|---|---|---:|---|---|---|
| Gym membership | Unspecified | 35 EUR | Invest in your fitness and wellbeing. | 🏋️ | month |
| Books and learning | Unspecified | 20 EUR | Build new skills and knowledge. | 📚 | book |
| Dinner with friends | Unspecified | 50 EUR | Create memories with people you care about. | 🍽️ | dinner |
| Quality headphones | Unspecified | 120 EUR | Upgrade your everyday listening experience. | 🎧 | pair |
| Weekend getaway | Unspecified | 250 EUR | Spend time exploring somewhere new. | 🧳 | trip |
| Technology fund | Unspecified | 800 EUR | Put money aside for your next computer. | 💻 | fund |

### Task 4.2 — Alternatives API integration completed locally

- Angular calls the existing authenticated `GET /api/alternatives` through the typed `AlternativesService` and the existing authentication interceptor. It renders server quantities and the existing EUR, loading, empty, zero-loss, and error states. The temporary `LocalAlternativesCatalog`, its six runtime entries, and the JavaScript quantity calculation were removed. The six entries recorded above remain the reference for a separately approved one-time production population through the Admin API.
- List responses keep the existing JSON array and its eight fields. Detail and administrative operations retain their contracts for valid data, and existing EUR rules, query filters, and role checks remain in effect. The consumer detail returns HTTP 404 for an invalid historical price.
- The API sums only positive loss records for the authenticated user. Historical zero or negative loss values are excluded because they cannot contribute to a positive spending comparison. With no positive losses, valid cards show zero quantity, cost, remaining amount, and percentage.
- PostgreSQL `numeric` can exceed .NET `decimal` range or precision. The service validates the database aggregate and price values for exact decimal representation. It excludes consumer records with invalid prices and omits only the affected item if the exact cost or whole-unit quantity is unrepresentable. Decimal remainder determines the whole-unit boundary without rounding up. A quantity above `Int32.MaxValue` is never clamped. If the total loss itself is unrepresentable or non-finite, the list returns HTTP 422 ProblemDetails because no reliable budget can be used. No historical records are written or removed.
- At the Task 4.2 checkpoint the page still requested `Dashboard.getDashboard(1)` solely for the all-time loss heading. The independent requests could disagree after concurrent writes or with legacy loss data. Missing metadata used the Stage 4.1 presentation, and cards were tracked by object identity. Task 4.3 removed these interim dependencies.
- No schema change was needed for Task 4.2. The combined endpoint, final DTO metadata, and removal of the temporary Dashboard dependency were the remaining implementation work at this checkpoint.
- Verification: .NET build succeeded with zero warnings and errors. Backend passed 76/76 versus the Stage 3 baseline of 69/69. All seven new backend cases and both existing migration tests passed in disposable local PostgreSQL. Alternatives Angular tests passed 8/8. Full Angular passed 88/89, matching the Task 4.1 baseline, with only the documented `App > should render title` failure. The Angular production build and `git diff --check` passed.

### Task 4.3 — Backend and Frontend DTO alignment completed locally

- The authenticated `GET /api/alternatives/catalog` returns `{ totalLost, currency, items }`. The service computes the authenticated user's positive loss total once and uses the same decimal value for every item and the heading, including when `items` is empty. The old `GET /api/alternatives` route still returns the item array. Both list routes share the same service, `category`, `search`, and `maxPrice` filters, authorization and HTTP 422 ProblemDetails behavior. Both list responses carry `Cache-Control: no-store`.
- Items retain `name`, `category`, `price`, `currency`, `quantity`, `totalCost`, `percentageOfLoss`, and `remainingAmount`. They add the persisted `id` and nullable `description` and `imageUrl`. The detail and Admin create and update responses populate the same additive fields. Existing Admin status codes and authorization remain in effect.
- Angular loads one typed catalog response through the existing interceptor. The page uses the server quantities, tracks cards by database ID, and displays available descriptions as text. It uses the neutral icon and item or items labels, leaves external images unloaded, preserves the EUR display and illustrative disclaimer, and distinguishes loading, empty, zero-loss, HTTP 401, and general errors. The temporary Dashboard dependency and intermediate presentation model were removed.
- The Task 4.2 safeguards still exclude invalid or unrepresentable items without modifying historical data, refuse unrepresentable or non-finite cumulative losses with HTTP 422, and preserve zero-loss and EUR behavior. A catalog with no eligible records is shown as empty. Extremely large API decimal figures are received as JavaScript numbers for display. Monetary comparisons and quantities are calculated exclusively on the server.
- Verification: .NET build succeeded with zero warnings and errors. Backend passed 78/78 versus 76/76, including both existing migration tests in disposable local PostgreSQL. Alternatives Angular passed 9/9 versus 8/8. Full Angular passed 89/90 versus 88/89 with only the existing `App > should render title` failure. The Angular production build and `git diff --check` passed. The EF Core design-time pending-model check found no changes since the last migration.
- Stage 4 is locally complete. Final review and a separately approved joint release are pending. Coordinate deployment so the new API is live and the catalog endpoint is verified before Angular starts calling it. The six original examples above are preserved for review. The exact production records, including required categories and any metadata representation, and any one-time population through the existing Admin API require separate approval. Production verification remains pending.

### Final Stage 4 local engineering review

The local engineering review is complete. At this review checkpoint, the release prerequisites included approval of the six exact records, successful production preflight, deployment coordination and smoke tests. Production verification and the catalog operation were pending at this local review checkpoint.

Two Angular regressions failed before the fixes: destroying the page did not cancel its request, and HTTP 422 gave a generic retry message. Both now pass. Alternatives passed 11/11, full Angular passed 91/92 with the existing App title failure, and backend passed 79/79 including both disposable PostgreSQL migration cases and the new 100-price deterministic oracle. Both builds succeeded, .NET reported zero warnings or errors, and EF reported no pending model changes.

The local HTTP and headless Chrome rehearsal used a fresh schema, disposable identities and a real Admin login. It verified ordinary-user write denial, creation, an empty catalog, zero losses, inactive exclusion, a recorded 100 EUR loss, both GET contracts, update from 35 EUR to 20 EUR, five units after loading the Angular route, and deletion. One catalog GET was observed independently of its CORS preflight. No manual visual inspection was performed. Test processes and isolated databases were stopped and cleaned up.

The engineering review and preliminary Stage 5/6 proposals are in [the review report](docs/stage-4-engineering-review.md). The EUR display precision limit for extreme JSON numbers and omission of ineligible records remain documented. The [release guide](docs/stage-4-release.md) contains preflight SQL, deployment and rollback steps. The [six proposed Admin API bodies](docs/stage-4-catalog.json) preserve the original names, descriptions and prices. The approval of these records, including categories, is recorded below.

### Stage 4 production preflight and catalog approval

On 2026-12-02 the user confirmed all six read-only preflight checks in Neon project betaware-production, branch production. The exact database name is a leading tab followed by betaware, with UTF-8 hex `096265746177617265`. All four expected EF Core migrations are present. Alternatives has the expected eight columns, primary key and identity configuration. The catalog was empty at preflight, with zero duplicate or invalid entries. The database had 18 transactions, all integrity counters were zero, and no user exceeded decimal.MaxValue. Stage 4 requires no EF Core migration.

The user recorded a Neon recovery reference at `2026-12-02 08:02:44.255226 UTC` (`2026-12-02 10:02:44.255226 Europe/Sofia`). Availability depends on the six-hour recovery history window. This reference identifies a point in recovery history and does not create a separate snapshot. Verify current availability before relying on it.

The user confirmed both Render services were Live at `6bc7414` and Auto-Deploy was disabled on both. This was the predeployment service state. The final deployed revisions and checks are recorded below. Stage 5 remains isolated on `stage-5-testing-performance` at `24d99f7c90203fe9e4253f083ecbcd732778433f`.

The user approved the exact six records below from [stage-4-catalog.json](docs/stage-4-catalog.json). The completed population and returned IDs are recorded below.

| Name | Category | Price | Currency | Description | ImageUrl | IsActive |
|---|---|---:|---|---|---|---|
| Gym membership | Fitness | 35 | EUR | Invest in your fitness and wellbeing. | `null` | `true` |
| Books and learning | Education | 20 | EUR | Build new skills and knowledge. | `null` | `true` |
| Dinner with friends | Dining | 50 | EUR | Create memories with people you care about. | `null` | `true` |
| Quality headphones | Technology | 120 | EUR | Upgrade your everyday listening experience. | `null` | `true` |
| Weekend getaway | Travel | 250 | EUR | Spend time exploring somewhere new. | `null` | `true` |
| Technology fund | Technology | 800 | EUR | Put money aside for your next computer. | `null` | `true` |

### Stage 4 production deployment and verification

The user confirmed completion on 2026-12-02. Render API and Angular are Live at `a86a605afbc0ff865753def2dffcf2a2cb7a5f0c`. The deployment order was API, catalog population, Angular. Auto-Deploy is back to On Commit on both services. The six preflight checks passed with 18 transactions and zero integrity exceptions. No new EF Core migration or schema change was needed.

The earlier anonymous HTTP checks observed 401 with Bearer on both Alternatives routes and 404 on the nonexistent control route. The user confirmed login HTTP 200 and an Admin claim for the existing account, plus HTTP 200 and Cache-Control no-store for both authenticated lists. The catalog envelope specified EUR. The existing administrator account, password and role were retained.

The user created the six approved records through the Admin API, each with HTTP 200. Returned IDs 1–6 correspond in order to the approved table above. Both authenticated lists returned six verified records, and the final Neon inventory and aggregates passed. The six names are unique, all records are active in EUR, descriptions match the approved text and ImageUrl is null. The rollback journal is local at `~/.betaware-stage4-catalog-journal.jsonl`, outside the repository.

The user confirmed **21/21 production smoke checks** across authentication (3), Alternatives (8), regression (7) and technical verification (3), including protected routes. The production page showed 100 EUR in recorded losses and quantities 2, 5, 2, 0, 0, 0 in approved catalog order. The user confirmed the presence of remainingAmount in the API response. Exact values were not supplied or independently verified. The reported Chrome Network evidence showed one successful GET to /api/alternatives/catalog and no additional Dashboard Fetch/XHR. The initial contentscript.js warnings appeared extension-related, and the user reported no other console errors. The evidence and limits are recorded in the [release record](docs/stage-4-release.md).

Production manual checks are user-confirmed. Browser observations are attributed to the user-provided evidence. The earlier local automated checks are separate. Stage 4 retains its verified 79/79 backend, 91/92 Angular and 11/11 Alternatives test results, successful builds and local end-to-end verification. The deployed revision retains the obsolete Angular root assertion in its test suite and the extreme-money display precision limit. Both were addressed separately on the isolated Stage 5 branch at `24d99f7c90203fe9e4253f083ecbcd732778433f`. Stage 4 met the production verification prerequisite for Stage 5 integration, which the user subsequently approved.

## Stage 5 local implementation

The user approved Stage 5 work on the separate unpublished stage-5-testing-performance branch. At this local development checkpoint, main was at the independently deployable Stage 4 revision e3ad062.

Calendar, PostgreSQL Admin authorization, legacy transaction list and empty Dashboard coverage were added. The old Angular starter assertion was replaced with shell and routing coverage. The protected layout now keeps a newer cross-tab session when a delayed 401 arrives before the storage event. Dashboard reporting projects four necessary fields instead of tracking full transaction entities. Calculations and existing request contracts continue to use their existing semantics.

Verified 89/89 backend tests including 2/2 disposable migration tests, 92/92 Angular tests and 11/11 Alternatives tests. Both builds, local Chrome smoke and the EF pending-model check passed. The [Stage 5 engineering report](docs/stage-5-engineering.md) contains before-and-after timings, local index plans, open pagination design choices and the two outstanding Dashboard range and exact EUR contract decisions. Stage 5 integration and publication require separate approval.

### Stage 5 completion checkpoint

On the isolated unpublished Stage 5 branch, the user approved cursor-based transaction pages of 20, 50 and 100 (default 20), a maximum of 24 inclusive Dashboard months for explicit two-sided ranges, additive exact EUR strings rounded away from zero at the midpoint, and continued composite index evaluation solely in disposable local PostgreSQL.

The new authenticated /api/transactions/page returns items, pageSize, previousCursor and nextCursor, with database order by stored timestamp and ID descending. Filters apply server-side, cursor scopes include user/filter/size and writes reset the UI to the first page. The old array remains available. The Transactions summaries now explicitly represent the current page. Dashboard rejects excessive two-sided ranges with ValidationProblemDetails. Alternatives adds totalLostDisplay and item presentation, retaining numeric fields and quantity arithmetic. Sub-cent positive prices carry a flag and display as “Less than 0.01 EUR”.

Backend 92/92 including both isolated migration tests, Angular 98/98, Alternatives 12/12, both builds successful, no pending EF model changes and local Kestrel/PostgreSQL/Chrome smoke passed. Four timezones each passed 29 targeted tests. The [engineering report](docs/stage-5-engineering.md) records the final review and contracts. The [index benchmark](docs/stage-5-index-benchmark.md) records reads, writes and bounded concurrent tests. Its composite index improved the measured pagination plans at a measurable batch insert and indexed-date update cost. A permanent index and migration require separate approval.

Stage 5 was locally complete at this checkpoint. The subsequent integration and production release decision are recorded below.

### Stage 5 integration and automatic release

The user approved merging Stage 5 into main and publishing it with existing Render Auto-Deploy. The integration merge `eaf8ebb95a567330e1cb9b17d324b051d93b4364` combines the Stage 4 production documentation commit `39f37c9` with Stage 5 head `24d99f7` without conflicts. The original Stage 5 branch remains available at that revision.

Integrated verification passed with 92/92 backend tests, including both existing migration tests in disposable PostgreSQL, and 98/98 Angular tests. The targeted timezone suite passed 29/29 separately in UTC, Europe/Sofia, America/New_York and Asia/Tokyo. The .NET build had zero warnings and errors, and both .NET Release publish and Angular production build succeeded. The local Kestrel/PostgreSQL/Chrome rehearsal passed. EF Core found no pending model changes. The integrated diff introduced no new migrations, tracked schema changes or dependency changes.

The permanent composite transaction index is deferred given the current production volume (18 transactions at the Stage 4 preflight), the ability to paginate with the existing schema, and the measured storage and write costs. The [benchmark report](docs/stage-5-index-benchmark.md) preserves the read, write and concurrency measurements.

Render Auto-Deploy is On Commit for both services per user confirmation. The user accepted the temporary API/client version mismatch risk. A new client can encounter a paging error while the prior API is still live. The [Stage 5 release plan](docs/stage-5-release.md) records the deployment checks and rollback. Live revisions and mandatory smoke tests were pending at this integration checkpoint. See the final Stage 5 verification below.

### Stage 5 production baseline and approved UI follow-up

The user confirmed both production services Live at `1c4660c09165d08d63f950b7b292a360d98bd790` and Auto-Deploy On Commit. Reported smoke results for that revision were **22/26 passed, zero reported failures and four unverified checks**. The account used for testing had only two transactions, limiting production Previous/Next coverage.

The user approved adding Transactions date filters, a 24-month preset and custom Dashboard ranges, and removing the UI PREVIEW badge. Transactions applies optional inclusive dates server-side with category and cursor scope, preserves dates across pagination and CRUD, and clears both dates and category while retaining page size. Dashboard preserves the default 12 months and 3/6/12 presets. Reset returns to 12 months. A custom range uses both dates and at most 24 inclusive calendar months. The combined Dashboard response drives totals and both charts. The monthly chart uses year/month identity and reduces label density on longer ranges while preserving all points. Backend contracts, the schema, investment calculations and authentication behavior retain their existing semantics. The optional index remains deferred.

Local verification passed with 92/92 backend tests, including the two existing migration tests in isolated PostgreSQL, 112/112 Angular tests, and 43/43 targeted tests in each of UTC, Europe/Sofia, America/New_York and Asia/Tokyo. All production builds and the .NET Release publish passed, with no pending EF model changes. Local Kestrel/PostgreSQL and Chrome verified filtered pagination, CRUD, Dashboard bounds and charts, and Alternatives. Desktop 1440 × 1000 and mobile-width 390 × 844 captures were visually checked. Production smoke verification was pending at this UI checkpoint. See [Stage 5 engineering results](docs/stage-5-engineering.md) and [release checklist](docs/stage-5-release.md).

### Stage 5 Alternatives icon follow-up

The user approved replacing the repeated diamond on the six Alternatives cards with decorative green outlines. The frontend maps names first and uses category icons or a tag for other records. The API remains the catalog source. Angular passed 113/113 and the production build passed. Local Chrome verified the six cards on desktop and mobile, with one catalog GET per page load. Production confirmation for this revision is recorded in the final Stage 5 verification below. See [Stage 5 engineering results](docs/stage-5-engineering.md) and [release checklist](docs/stage-5-release.md).

### Stage 5 final production verification

The user confirmed both Render services Live at `68fcc416cc4b39b85494eba2a92c26eeda94d59d` with Auto-Deploy On Commit. Stage 5 is complete within the documented verification scope. It required no new EF Core migration, schema change or production catalog modification. The permanent index remains deferred because current production data volume does not justify a migration and its measured write and storage costs. The [local benchmark](docs/stage-5-index-benchmark.md) preserves the read improvements and trade-offs.

Delivered work includes backend and Angular regression coverage, persisted Admin authorization tests, cross-tab session handling, and the Dashboard query projection. Transactions supports cursor navigation with 20, 50 and 100 rows, preserves the legacy endpoint and combines category with inclusive date filters. Apply and Clear manage the active filters, which persist through navigation and CRUD refreshes. Dashboard supports 3/6/12/24-month presets and custom dates, limits explicit ranges to 24 inclusive calendar months, and no longer shows UI PREVIEW. Alternatives displays exact EUR amounts and six decorative SVG icons with category-based fallback.

The latest backend and expanded timezone runs were recorded for the UI follow-up at `7bb1fb0`: backend 92/92 and 43/43 in each of UTC, Europe/Sofia, America/New_York and Asia/Tokyo. That revision also passed 112/112 Angular tests, production builds and isolated local end-to-end checks. The icon-only revision `68fcc41` passed 113/113 Angular tests, the Angular production build and local desktop/mobile Chrome verification. See the [engineering results](docs/stage-5-engineering.md) for the evidence by revision.

The initial production smoke result was **22/26**, with zero reported failures and four initially unverified. The user confirmed **23/23** for the subsequent UI smoke run: Transactions 9/9, Dashboard 8/8 and Regression and Design 6/6. The supplied screenshot showed the frontend rejecting a 25-inclusive-month range with the expected message. The user confirmed correct 24-month behavior and all five final checks at the deployed revision. The [release record](docs/stage-5-release.md) lists all five and distinguishes local API verification from production evidence.

Full Previous/Next traversal with more than 20 records, the HTTP 400 response in production for an excessive Dashboard range, and the native date picker on a physical mobile device were not verified in production. These are verification limits rather than reported failures. The corresponding pagination and API scenarios passed locally. Benchmark timings describe local workloads. At this Stage 5 checkpoint, Stage 6 implementation still required separate approval.

### Stage 6 local verification

The approved hardening work includes API liveness/readiness, safe correlated diagnostics, HS512 startup validation, HTTP headers, explicit-proxy enforcement, non-root Docker, serialized investment seeding, and local/CI documentation. Backend 110/110 passed with isolated PostgreSQL, including both existing migration tests. Angular passed 113/113, and 43/43 passed in UTC, Europe/Sofia, America/New_York and Asia/Tokyo separately. Debug, Release, publish, the Angular production build, Linux amd64 Docker runtime, and local browser verification passed. EF Core found no pending model changes. The permanent index remains deferred.

The final verified application-code revision is `7b8cc9b35e9d7b6f1c31f842a979112988bd55ef`. Earlier candidate `ef29c59` already contains the HTTP 413 correction from ancestor `2dec96b`. The final rebuild, full suites and browser/container verification were repeated from the clean application revision. Trivy scanned the exact Linux amd64 image and found 35 medium and 5 low Ubuntu package findings, with no fixes reported. The scanned .NET manifests and production-only npm audit reported no findings. The full npm tree still reports 11 development-tool entries without a supported targeted update. Tablet Transactions overflow was fixed and verified at five viewport widths. The documented Angular security headers and CSP were tested locally with the production bundle and a loopback TLS gateway. Stage 6 was still unpublished at this local checkpoint. See the [engineering results](docs/stage-6-engineering.md) and [controlled release plan](docs/stage-6-release.md). Preserve all previously documented production follow-ups.

### Stage 6 CI release checkpoint

CI correction `a00ba91` moves `BETAWARE_TEST_POSTGRES_PORT` into the environment of the Backend test and EF model steps. The original job-level context was invalid. The dynamically mapped PostgreSQL port uses the string property `job.services.postgres.ports['5432']`. Official actionlint 1.7.12 reproduced the original context error and passed the corrected workflow. All run blocks passed Bash syntax checks. The local Backend run against disposable PostgreSQL passed 110/110 with zero skipped, including both migration cases and persisted Identity integration. Debug and Release builds passed without warnings, Release publish succeeded, and EF Core found no pending model changes. Application code remains at `7b8cc9b`.

The owner approved automatic Render deployment after successful CI checks and reported that both services are configured for it. The production startup compatibility gate and hosted CI results must be confirmed separately before recording release completion. Existing dependency advisories and production verification follow-ups remain recorded.

### Stage 6 and overall project completion

All six approved stages are complete within their documented scope. The Stage 6 release is `c3d5d34688034e197bcb0216763d01d63b35f514`. Both hosted jobs succeeded. The API deployed automatically, and Angular was deployed manually and became Live on December 2, 2026 at 15:34 according to the owner-reported Render Events screenshot. The public Angular build matched all 16 JS/CSS assets, and the owner confirmed the tablet fix at 768 px. Both health endpoints returned HTTP 200 with `Healthy`.

The owner confirmed **20/21** production smoke checks with no reported failures, and **9/9** checks after CSP enforcement. The public HTTP verification confirmed the four frontend security headers, the exact enforcement policy and its HTML handler hash. The multi-page production pagination case remains unverified and passed locally. Physical mobile date-picker behavior, actual ingress and rate-limit partition separation, deliberate production lockout and independent verification of existing production Admin membership remain outside the completed verification scope. Keep After CI Checks Pass and observe Angular automation during the next legitimate frontend release. The exact Render-built image remains outside the local Trivy scan.

The project has a separated Angular, ASP.NET Core and PostgreSQL architecture, explicit Identity and authorization controls, bounded health probes, structured diagnostics, a non-root runtime and reproducible verification. Cursor pagination and Dashboard query changes reduce work on bounded paths. Benchmark measurements remain local and the permanent index is deferred. Pinned CI actions, operating and rollback instructions, and the disclosed advisory and deployment follow-ups make the engineering work reviewable as a portfolio project. Routine dependency review, provider monitoring and release verification continue after roadmap completion.

## BetAware v1.1 — Investment Expansion

v1.1 is production-complete within the agreed scope as of December 3, 2026. The owner confirmed both Render services Live at `b23ddaebcfb73fb8230469d28fbb9ffce2d0b624`. The two-push sequence deployed the Backend at `17e1042e9a7f480cb5a3cb9ccace20f6b694c08a` before the catalog transaction and the Angular cutover. Both GitHub Actions jobs passed for each push. The verified application revision is `3d9cdc7e6da4c30c677d041073508bd4171ad3c5`. The completed original six-stage roadmap is preserved.

The eight catalog scenarios support independent card horizons of 1, 5, 10, 25 and 50 years through one authenticated API response, decimal server calculations and exact EUR strings. The four approved expansion records have IDs 5–8. The original four records and migrations were preserved. The owner confirmed successful COMMIT, no duplicates or schema change, and the original rollback journal saved outside Git. The six-hour Neon Restore window and `2026-12-03T08:03:49.232485Z` are historical evidence from the insertion.

Public verification matched all 15 JS/CSS assets and index HTML on three routes, confirmed enforcing CSP and the four security headers, and verified API health, anonymous authorization, CORS and no-store. The owner confirmed **28/28** production smoke checks with zero failures or unverified items in that checklist. Local Backend passed 115/115, including both existing migrations, Angular passed 115/115, and timezone suites passed 43/43 in each of four timezones. Debug, Release, publish, Angular production build, end-to-end, Linux amd64 Docker runtime, CSP and actionlint passed. The EF model has no pending changes. Detailed hosted logs returned HTTP 403, so hosted test totals remain unavailable.

**Open operational task — Angular Auto-Deploy.** Angular required a manual deployment again after successful CI. This is the second observed occurrence after Stage 6. The cause remains unconfirmed. Keep After CI Checks Pass enabled and preserve all outstanding Stage 6 verification items. The permanent transaction index remains deferred. [Engineering and results](docs/v1.1-investment-engineering.md) · [Assumptions](docs/v1.1-investment-assumptions.md) · [Release and rollback](docs/v1.1-investment-release.md)

## BetAware v1.2 — Mobile Experience

v1.2 is implemented and locally verified on `feature/mobile-experience`, application revision `b28a3d5f9dc6073170f8474716acfb3e897ed00c`. The development branch starts at the completed local v1.1 documentation revision. The initial v1.2 release was published at `a4dc98f5a5f892278241d08a8ab71d3e30899cd5` and independently matched the public Angular build. The original Stage 1–6 roadmap and v1.1 production evidence are unchanged.

The authenticated shell uses an accessible drawer and sticky compact header below 768 CSS px. Dashboard, Transactions, Alternatives, Investments and forms support narrower widths. Transactions retains the desktop table and shares the same data and actions with mobile cards. API, financial calculations, catalogs, authentication, authorization, Docker, migrations and dependencies are unchanged.

Local verification passed 123/123 Angular, 115/115 Backend and 44/44 timezone tests in each of four zones. Chromium passed 60 page/width checks and end-to-end testing against isolated PostgreSQL under the inherited enforcing CSP. The owner reported a working navigation drawer and overlapping native Transactions date fields on physical iPhone Chrome. A local correction stacks the shared Transactions and Dashboard fields below 768 px. At that checkpoint, physical-device acceptance and the corrective frontend push were pending. The recurring Angular Auto-Deploy issue remains a separate open operational task. [Engineering](docs/v1.2-mobile-engineering.md) · [Verification](docs/v1.2-mobile-test-matrix.md) · [Release and rollback](docs/v1.2-mobile-release.md)

### v1.2 production completion

The initial v1.2 release `a4dc98f5a5f892278241d08a8ab71d3e30899cd5` was followed by the frontend correction `f07444d5bdb9f5c7b94e3370d68f21fb22092b76`. Both GitHub Actions jobs passed for the corrective SHA. The owner accepted the mobile design in Chrome on a physical iPhone and confirmed that neither the initial manual zoom-out nor the overlapping native date fields recurred. The tablet Dashboard scroll is confined to the chart container and is accepted. Final production acceptance: **26/27 passed, zero failed, one unverified**. Multi-page Transactions pagination is unverified in production and passed locally against disposable PostgreSQL.

Public verification showed 6/6 HTML routes and 14/14 byte-identical JS assets. HTML and CSS differ from the local build in Google Fonts URLs and the resulting stylesheet filename. Isolated Chrome confirmed that Inter was rendered with the existing enforcing CSP. The provider evidence, font MIME discrepancy, cross-browser limitations, rollback and unresolved Angular Auto-Deploy task are recorded in the [release closeout](docs/v1.2-mobile-release.md#final-production-acceptance). Existing Stage 1–6 findings and separate follow-ups remain applicable.

## BetAware v1.3 — Alternatives Expansion

Local application revision `f6ea28d3e08a1346fc8db057f906f324be51a5de` on `feature/alternatives-expansion` expands the supported catalog to 24 and adds local name search, dynamic category selection, affordable-only, price sorting, result count and filter reset. The original Stage 4 catalog is preserved. At local handoff the eighteen new payloads were staged for separate production approval. Authentication, API contracts, Backend, EF migrations, financial calculations and v1.2 mobile behavior remain unchanged.

Verified 127/127 Angular, 115/115 Backend, 44/44 in each timezone, both production builds, 18/18 responsive cases plus a large-value case, the independent API oracle, Chromium end-to-end and enforcing CSP. The v1.2 correction was the production baseline at the local handoff. [Catalog](docs/v1.3-alternatives-catalog.md) · [Engineering](docs/v1.3-alternatives-engineering.md) · [Release and rollback](docs/v1.3-alternatives-release.md)

### v1.3 production completion

BetAware v1.3 is complete within the verified scope as of December 4, 2026. Angular is Live at `983062a6471b5b4c0adf0872ab254192323c5f1c` following a manual Render Dashboard deployment. Hosted Backend and Frontend jobs succeeded. The published build matched 6/6 HTML routes and 15/15 JS/CSS assets by SHA-256. Enforcing CSP and security headers matched, and API liveness/readiness returned 200 Healthy. The exact Backend Live SHA remains unconfirmed separately.

The completed production catalog contains 24 verified rows, original IDs 1–6 unchanged and eighteen new IDs 7–24, with zero duplicates, pending operations, migrations or schema changes. The owner accepted **38/39 checks (97.44%), zero failures**, including **8/8 in Chrome on a physical iPhone**. The multi-page Transactions check passed locally and remains unverified in production. The rollback journal stays private, and the six-hour Restore window is historical evidence.

Keep After CI Checks Pass on both services. The recurring Angular Auto-Deploy issue remains unresolved. [Production acceptance and rollback](docs/v1.3-alternatives-release.md#final-production-acceptance)

## Documentation rules

- Maintain this file as the persistent project context and update it after completed and approved development tasks.
- Distinguish historical information, verified repository facts, verified runtime behavior, and proposed improvements.
- Record discrepancies between the project history and the current repository explicitly.
- Mark tasks completed only when the work and required verification are complete.

## BetAware v1.4 — Account Management & Security

Local implementation and verification are complete on `feature/account-management` at application commit `1902e45e51c210b13b3162df80dfe25c4094d4c1`. This is a separate release candidate after the completed roadmap and v1.3. It includes accessible brand navigation, My Account, display-name updates, password change, password recovery, email verification and resend. Existing users keep password-based access. Email recovery requires verified ownership, and verification requires both the link and the account password. Earlier JWTs are revoked after a password change or reset. Cutover requires one-time sign-in because current v1.3 JWTs do not carry the new stamp.

Verification recorded 129/129 Backend, 136/136 Angular, 44/44 timezone tests per zone, 30/30 responsive measurements, successful product builds, local end-to-end verification and non-root Docker checks. The sole new migration creates the encrypted key-ring table. Production provider activation, real email acceptance and deployment require separate approval. Neither the existing roadmap nor prior production limitations have changed. [Progress](docs/v1.4-account-management-progress.md) · [Engineering](docs/v1.4-account-management-engineering.md) · [Security](docs/v1.4-account-management-security.md) · [Test matrix](docs/v1.4-account-management-test-matrix.md) · [Release](docs/v1.4-account-management-release.md)

The final v1.4 follow-up polished authentication forms and added direct Base64 PKCS#12 loading for Render Secret Files. Verified 140/140 Backend, 138/138 Angular, 30/30 responsive checks, Angular production CSP, EF model consistency and encrypted key continuity across two non-root Docker containers. The [release instructions](docs/v1.4-account-management-release.md#certificate-delivery-on-render) still require actual Render mount verification and separate approval for real email, the existing-account transition, production migration and deployment.

### v1.4 Mailjet local checkpoint

The original Brevo HTTP 403 reported an inactive SMTP account. The owner selected Mailjet and independently confirmed Send API acceptance and receipt in Gmail and ABV Spam. That placement is accepted for the portfolio release. A custom sending domain and authentication improvements are deferred. The v1.4 API now supports Mailjet with per-message tracking disabled, preserves encrypted key persistence, and retains Brevo and local pickup. Existing account behavior and the database schema are unchanged by this integration.

Final local verification passed 167/167 Backend tests against isolated PostgreSQL and 138/138 Angular tests. Backend Debug/Release and publish, Angular production build and the EF pending-model check passed. The owner confirmed 9/9 manual checks through the local BetAware application with Mailjet: registration, verification email delivery, resend, email verification, forgot password, reset password, login with the new password, change password and JWT session invalidation. An independent read-only check of the local acceptance database found one account with confirmed email. Individual delivery events and the original delivered URL fragments were not independently inspected.

The Mailjet integration and owner acceptance were committed locally at `56acf325a384d3c84d6b6850e84d315b87d9d294`. The owner accepts Spam placement. A custom sending domain and SPF/DKIM/DMARC improvements remain deferred. [Engineering](docs/v1.4-account-management-engineering.md#mailjet-integration) · [Acceptance evidence and release gates](docs/v1.4-account-management-release.md#local-real-email-acceptance)

### v1.4 production migration checkpoint

The owner applied and verified `20261207102058_PersistAccountProtectionKeys` in Neon project `betaware-production`, branch `production`, database HEX `096265746177617265`. Migration history increased from four to five records with EF product version `10.0.4`. Both counts stayed at 12 users and 20 transactions. The catalogs contain eight investment scenarios and 24 alternatives. The owner confirmed the `Id` identity column, primary key, `Xml` column, empty key ring and zero account-integrity findings. The pre-migration recovery reference is 2026-12-07 20:12:03.29728 UTC. The six-hour restore window was confirmed at preflight. The owner recorded HTTP 200 Healthy from liveness at 20:14:52 UTC and readiness at 20:15:00 UTC. This verification was performed while the production application was still at v1.3.0.

A dedicated production PKCS#12 certificate was prepared outside Git. The actual application configuration loaded its Base64 form with email delivery disabled, stored one encrypted key in disposable local PostgreSQL and decrypted a test payload in a separate process. Render secret preparation and runtime mount verification, Backend-first CI and deployment with email disabled, Angular deployment and public route verification, Mailjet activation, production acceptance and release publication remain separate gates. [Production migration and release sequence](docs/v1.4-account-management-release.md#production-migration-acceptance)

### v1.4 Backend production acceptance

The Backend-only release `34a2893b5c517220a28978d3dac247a399348da8` passed both hosted CI jobs and became Live via Render Auto-Deploy. Public liveness and readiness returned Healthy, protected operations returned HTTP 401 without a bearer token, and the unchanged v1.3 Angular client remained Live at `983062a`. Email delivery stayed disabled.

The owner confirmed all seven Backend acceptance checks: reauthentication, sign-in with the existing password, Dashboard, Transactions, Investments, Alternatives and access to existing user data. The owner also confirmed encrypted PostgreSQL Data Protection keys, no plaintext key material and unchanged migration history. Frontend deployment, production frontend acceptance and Mailjet activation remain separate steps.

### v1.4 display name correction

The owner reported that saving a display name in My Account updated the profile, but Dashboard still showed the previous name after a refresh and only displayed the new name after signing in again. Production frontend acceptance was reported as 16/16 before this finding. The defect was reproduced locally on the released frontend. Dashboard initialized its display name from the signed JWT's `fullName` claim, which remains fixed for the life of that token. The profile write and response already contained the current name.

The local frontend correction uses the authenticated account profile response for display, scoped to the current session. A successful write updates the shared value, failed writes leave it intact, and a restored session reads the latest profile from the API. Older responses cannot restore a previous name after a successful write or publish a name into a replacement session. JWT contents, authentication, session stamp validation and Backend contracts are unchanged.

Local verification passed 142/142 Angular tests, 48/48 timezone cases in each of the four CI timezones, the production build and the existing CSP handler check. Browser checks against isolated local PostgreSQL reproduced the original issue, then verified the corrected name after save, refresh, a reopened tab and subsequent sign-in. The existing 390 px mobile layout retained its navigation and My Account behavior without horizontal overflow. The correction was deployed at `ffc427b86e1a88eccda8ffd92c286f116af6d7b9` and the owner confirmed Display Name synchronization in production.

### v1.4 production email and security acceptance

The owner enabled Mailjet in Render and confirmed production account and email acceptance **9/9**: registration, verification email delivery, resend, email confirmation, recovery email delivery, reset, sign-in with the new password, authenticated password change, and rejection of the old JWT session. Earlier results remain 167/167 Backend, 142/142 Angular, 7/7 Backend production acceptance, 16/16 Angular production acceptance and 9/9 local email acceptance. The production encrypted PostgreSQL key ring, independent PKCS#12 backup and password recovery were previously owner-confirmed.

Independent read-only verification confirmed GitHub main and both Render services at `ffc427b86e1a88eccda8ffd92c286f116af6d7b9`. The current Backend deployment was triggered by an environment update and is Live. Both services retain After CI Checks Pass. HTTPS health, anonymous bearer protection, CORS allowlist and enforcing CSP passed. The visible Render runtime log included startup completion and no certificate or key-ring error. There was no independently correlated per-message Mailjet log or provider delivery record in this review. The owner's actual receipt is recorded separately.

The owner completed production Data Protection restart acceptance, 8/8. An unused pre-restart verification link worked after the restart, its URL fragment was cleared, and reuse was rejected. The Gmail sender and accepted Spam placement remain, and a custom sending domain is deferred. The queue is process-local, Render Free can cold start or restart, and certificate rotation must preserve decryption of existing keys. [Final acceptance and release gates](docs/v1.4-account-management-release.md#final-production-email-and-security-acceptance)

### v1.4.0 release acceptance closure

Render Events independently showed the Backend restart on the accepted application revision `ffc427b86e1a88eccda8ffd92c286f116af6d7b9`. Both Render services were Live on that application revision at the pre-publication checkpoint, both health checks passed, and both services retained After CI Checks Pass. The release tag targets the documentation revision with the same application tree.

The owner confirmed Mailjet Delivered statuses and Inbox receipt for the controlled verification message. Earlier and later PostgreSQL checks matched: one key-ring row with highest ID 1, one encrypted key row, no plaintext key rows, and five migrations ending with `20261207102058_PersistAccountProtectionKeys`. The independent protected PKCS#12 backup and password recovery from a separate password manager were owner-confirmed. [Final release record](docs/v1.4-account-management-release.md#final-release-checklist)

## BetAware v1.5 — Advanced Analytics & Insights

Stage 1 audited the official v1.4.0 baseline. Stage 2 is implemented and verified locally on `codex/v1.5-advanced-analytics`, based directly on `1d736588b4c84382de5d256a5e50300754450577`. The owner approved a separate authenticated EUR Analytics API with inclusive calendar ranges covering up to 60 months, PostgreSQL-side reporting, monthly and yearly totals, comparisons, averages, exact monetary strings and historical data warnings. The Dashboard and Angular client are unchanged. No schema, migration, dependency or index changes were made.

Verification passed 173/173 Backend tests on a disposable loopback PostgreSQL instance, including six Analytics integrations and all existing migration-related tests. Restore, Debug, Release, publish and EF pending-model verification passed. Debug and Release had zero warnings or errors. The existing `dotnet-ef 10.0.8` produced its expected version-age warning against EF Core `10.0.16`. The measured reporting command aggregates both periods and data quality in one database statement. A separate existing Identity read verifies the session stamp. The benchmark, contract details and limitations are recorded in the [Backend Analytics engineering record](docs/v1.5-analytics-backend.md). The owner accepted Stage 2 and it was committed locally as `42bc7229a1830710a12fe751262900ca09b72196`. Production remains on v1.4.0.

### v1.5 Stage 3 — Angular Analytics page

The protected lazy `/analytics` page uses the complete Backend contract and the existing authenticated HTTP pipeline. Desktop and mobile navigation, calendar presets and custom dates, exact EUR summary and comparison, historical warnings, empty/error states and manual retry are implemented. Report data is session-scoped and kept in memory. Angular performs no financial arithmetic. The existing Dashboard is unchanged.

Verification passed 164/164 Angular tests, 70/70 timezone checks per tested zone, and the production build. Local browser integration with the actual API and disposable PostgreSQL verified authenticated navigation, default and custom ranges, reference values, validation, empty histories, an induced failure and Retry, refresh, mobile navigation and logout. Detailed evidence and startup instructions are in the [Angular Analytics engineering record](docs/v1.5-analytics-frontend.md). The owner reviewed the page, confirmed general functionality and approved Stage 4. Their feedback about visual monotony, insufficient color differentiation and repetitive cards is deferred to Stage 6. Individual owner checklist results were not supplied.

### v1.5 Stage 4 — Data Visualization

The accepted Stage 3 is committed locally at `3b40c50d044309f9252931d3477137fa880e283a`. Stage 4 adds Analytics-only monthly and yearly paired bars, a signed monthly net-result trend and exact accessible tables using the existing response. It retains all periods, marks partial intervals, distinguishes empty data from recorded zero and breaks the trend across missing observations. No additional queries, dependencies, Dashboard or Backend changes were introduced.

Verification passed 171/171 Angular tests, 77/77 in each of the four timezone runs and the production build. Local optimized Chromium verification confirmed the existing enforcing CSP, chart and table values, responsive containment, keyboard access and logout using the disposable acceptance dataset. The desktop and mobile screenshots use only synthetic data. See the [Stage 4 evidence and scope](docs/v1.5-analytics-frontend.md#stage-4--data-visualization). The broader Stage 6 visual feedback remains deferred. The owner explicitly confirmed all nine manual Stage 4 acceptance checks passed and approved Stage 5.

### v1.5 Stage 5 — Smart Insights

The owner confirmed Stage 4 manual acceptance, 9/9. The accepted visualization commit is `6cd11806939209580c41642bd2ec81165e1b1797`. Stage 5 adds local deterministic insights derived from the current session's Analytics response, with exact comparisons, a three-item primary limit, independent coverage notices and conservative historical-data safeguards. There are no additional report requests, external services, persistent insight data, Backend changes or Dashboard changes.

Angular passed 195/195, the timezone suite passed 101/101 per zone, and the production build passed. Local Chromium verified the optimized page with the existing enforcing CSP, the synthetic reference periods, desktop and mobile layouts and session cleanup. See the [Stage 5 rules and evidence](docs/v1.5-analytics-frontend.md#stage-5--smart-insights). The owner explicitly confirmed all seven Stage 5 manual acceptance checks passed and approved Stage 6.

### v1.5 Stage 6 — Responsive Design & UX

The owner confirmed Stage 5 manual acceptance, 7/7. The accepted Smart Insights commit is `768a83d942465ce03114d99215fea3c4649c5913`. Stage 6 adds an Analytics-scoped palette, a featured net metric with six local icons, a compact period bar, clearer comparisons, refined chart/table presentation and distinct Smart Insights styling. The API, exact calculations, deterministic insight logic and chart geometry are unchanged.

Angular passed 200/200, the timezone suite passed 106/106 per zone and the production build passed. Local optimized Chromium verified the enforcing CSP, reference scenarios, keyboard controls and nine widths from 320 to 1440 CSS px. Before/after review screenshots use synthetic data. See the [Stage 6 evidence and physical-device checklist](docs/v1.5-analytics-frontend.md#stage-6--responsive-design--ux). The owner approved the Stage 6 redesign and deferred physical iPhone acceptance to Stage 8. This remains mandatory before the official release. Yearly Overview leaves unused horizontal space for a single year. This cosmetic observation is non-blocking.

### v1.5 Stage 7 — Testing & Security Review

The owner accepted the Stage 6 redesign and deferred mandatory physical iPhone Chrome verification to Stage 8. Stage 6 is committed at `f06e37b318cd206b0fbe7bb9ff8e09e2e94904d9`. The single-year Yearly Overview keeps some unused horizontal space as a non-blocking cosmetic observation.

Stage 7 passed 174/174 Backend and 200/200 Angular tests with zero failures or skips. The timezone suite passed 106/106 per zone and all builds, publish and EF model checks passed. Local optimized browser and published API E2E used disposable PostgreSQL and pickup email. No application fixes were applied. Existing development dependency advisories and large-history plan sensitivity are documented, along with CI timezone coverage and the proposed Backend-first release gates. See the [Stage 7 verification and rollout plan](docs/v1.5-testing-security.md). Conditional local GO for separate Stage 8 preflight approval. Hosted CI, live settings and smoke tests, and physical iPhone acceptance remain outstanding. The owner approved local Stage 7 closure. Stage 8 production deployment requires separate approval.

### v1.5 Stage 8 — Phase A acceptance and Phase B local integration

Phase A is production-accepted at `270540e9b94ff14f55ecff090ebdd4198409d08a`. GitHub Actions run `48264067451` succeeded for Backend and Frontend on that exact SHA. Previous hosted evidence recorded 173/173 Backend tests, 142/142 Angular tests and 48/48 timezone tests per zone. The prior production review verified matching Phase A public assets (22/22), enforcing CSP, API health, anonymous Analytics bearer protection and CORS. Render showed both services Live on the Phase A SHA with After CI Checks Pass. The Angular deploy was automatic. The API had an earlier automatic deployment, and its Live deployment of the same SHA at that review was manual. The owner separately confirmed all five protected v1.4 screens worked and an authenticated Analytics request returned HTTP 200 with no-store, EUR currency, period and report checks passing. The official stable release remains v1.4.0.

Phase B was integrated locally from `9709d9958e9ccfd00f21e65aa31671430c61f49b` and the accepted Phase A SHA in merge `0fce00532d49eaba300004a4cfb25836ebcdcfa4`, without conflicts. API implementation, migration inventory, infrastructure and the 554 approved dependency/version and integrity pairs are unchanged. The existing Frontend timezone CI step now includes `analytics.spec.ts`. Backend 174/174, Angular 200/200 and the expanded Angular timezone suite 106/106 per zone passed with no failures or skips. Backend Debug/Release, publish, EF model check and the optimized Angular build passed. The local browser smoke test and 23/23 asset comparison passed, including enforcing CSP.

**Historical Phase B publication gate.** A fresh frozen Linux amd64 install reproduced the approved Node and Bun inputs, but the full Bun audit reported three Moderate advisories for the transitive build dependency `css-what@7.0.0`. The production-only audit reported zero findings. Functional verification ran as a separate diagnostic against the same installed dependency tree. The subsequent CSS remediation resolved this blocker without changing the audit gates. [Phase B evidence and recovery sequence](docs/v1.5-testing-security.md#stage-8-phase-b-local-integration)

### v1.5 Stage 8 — Phase B CSS audit remediation

The former Phase B audit blocker was resolved locally. Exact-package overrides for `beasties@0.4.1` and `css-select@6.0.0` both resolve to `css-what@8.1.0`. The two existing consumers remain on their approved versions and the other 553 package/version and integrity pairs are unchanged. The clean frozen Bun install passed both audits with zero findings. Angular passed 200/200 and 106/106 per timezone, with zero failures and skips. The production build matched all 23 prior HTML, JavaScript and CSS artifacts. The enforcing CSP and the optimized Chromium smoke test passed.

Backend code, tests, dependencies, migrations and CI were verified unchanged against the prior Phase B candidate, so the existing 174/174 Backend evidence is retained. This local candidate later became the accepted Phase B production revision. Phase A remains the recovery baseline. [Phase B CSS remediation evidence](docs/v1.5-testing-security.md#stage-8-phase-b-css-dependency-remediation)

### v1.5 Stage 8 — Production acceptance evidence

GitHub main and both Render services were verified on `32377583aee8adf7b1208773b05bfede517df134` on December 10, 2026. Both services deployed via Auto-Deploy, remain Live and retain After CI Checks Pass. GitHub Actions run `48508573183` passed both jobs. Hosted Backend was 174/174 and Angular was 200/200. Both Bun audits, the builds and EF model validation passed. The hosted timezone step passed 77/77 per zone. The 106/106 per zone result is from the expanded local suite, which additionally runs the Analytics chart and insights suites. No failures or skips were reported among the executed tests.

The public client matched the verified build for all 23 HTML, JS and CSS assets. Public health checks, anonymous route protection, CORS, no-store, enforcing CSP and the stylesheet-handler hash passed. The owner confirmed 10/10 desktop and 8/8 physical iPhone Chrome checks in production. This satisfies the deferred Stage 6 physical-device criterion and is owner evidence.

**Stage 8 is complete.** The owner explicitly approved production acceptance and the distinction between 77/77 hosted and 106/106 expanded local tests per timezone. The hosted loop is retained as verified. The owner's production checks covered authenticated Analytics and existing features. The earlier authenticated Phase A API check also confirmed HTTP 200, no-store, EUR, period and report content. Independent Phase B probes recorded HTTP 200 Healthy for both health routes and HTTP 401 Bearer for anonymous Analytics. There are no new database migrations or indexes and no additional infrastructure requirements.

**Stage 9 is in preparation.** The official stable release remains v1.4.0. The v1.5.0 documentation, proposed English release notes and approval gates are in the [release record](docs/v1.5-analytics-release.md). Documentation commit, push, tag and GitHub Release publication await separate approval.

## BetAware v1.6 — Demo Mode & Navigation Improvements

The owner approved Stage 1 and the nine-stage v1.6 roadmap. The approved architecture is frontend-only with local CRUD, a 53-record fictional 24-month dataset, tab-scoped storage, real-session priority and mandatory financial parity before Stage 3 acceptance. The agreed storage limits are 500 records and 512 KiB. Demo catalog snapshots and financial page integration belong to Stage 3. Onboarding, navigation and responsive work retain their later gates.

Stage 2 is implemented locally on `codex/v1.6-demo-navigation` in the dedicated `v16-demo-navigation/BetAware` worktree, based on the tagged v1.5.0 commit `434b6db4dd5b95ece8fbef0be12df895399edfa3`. The demo engine has versioned snapshots, validated sessionStorage with memory fallback and stale-storage protection, deterministic seed data, exact-cent CRUD and an Angular API barrier before Bearer attachment. Existing production routes and account authorization retain their behavior.

Local validation recorded 62/62 targeted Angular tests, 262/262 full Angular tests and 168/168 in each of four timezones, with zero failures and skips. The production build and both Bun audits passed. A loopback browser harness verified refresh, tab isolation, opener copying, Exit and the API barrier. Backend and CI remain unchanged. The accepted Backend 174/174 result was not rerun. The owner accepted Stage 2 as complete. Stage 3 was subsequently approved. Later onboarding and UX must explain the memory-only, write-blocked and cleanup-unconfirmed states. The build retained the v1.5 CSP stylesheet-handler hash. [Stage 2 specification and evidence](docs/v1.6-demo-session-engine.md)

### v1.6 Stage 3 — Demo functional integration

**Complete and accepted locally.** On December 11, 2026, the owner confirmed all 10 manual checks in the engineering record. Five existing Angular pages use typed workspace providers. The local providers use validated snapshots and approved illustrative catalogs. The real providers retain the existing authenticated service contracts. At Stage 3 closeout, public demo entry and production demo routes were pending separate approval.

Stage 3 engineering evidence retained at acceptance includes 273/273 Angular tests, 11/11 new Stage 3 Angular tests, 174/174 Backend tests executed against isolated PostgreSQL, and 179/179 per timezone across UTC, Europe/Sofia, America/New_York and Asia/Tokyo. No tests failed or were skipped. Financial parity passed for 26 synthetic datasets, 178 actual ASP.NET Core API responses and 53,272 field comparisons, with exact monetary string agreement and one ULP allowed only for raw numeric averages and investment results. No financial discrepancies were detected in the tested cases. The separate engineering browser checks verified the five demo pages with zero Fetch/XHR/API requests, no CSP warnings and successful real-mode regressions.

The Angular production build and both Bun audits passed with zero Bun audit findings. The initial bundle changed from 308.50 kB to 308.38 kB and the CSP stylesheet-handler hash stayed unchanged. The production build excludes the demo catalogs and financial modules until the public demo entry and routes are wired. Repeat bundle measurements after Stage 4. Git whitespace checks passed.

Stage 3 Backend compilation reported NU1902 for the unchanged Identity 10.0.3 packages. Stage 7 must investigate the affected packages, applicable advisories, exploitability and compatible remediation. Successful functional tests leave these security findings open. Any dependency changes require separate owner approval. An explicit security disposition is required before production deployment.

The 500-record and 512 KiB limits still apply. sessionStorage restoration, independent browser tabs and initially copied snapshots retain the Stage 2 limitations. Later UX stages must explain memory-only, write-blocked and cleanup-unconfirmed statuses. Revalidate financial parity when financial rules or either versioned illustrative catalog changes. [Architecture, test evidence and owner acceptance record](docs/v1.6-demo-financial-integration.md)


### v1.6 Stage 4 — Demo entry and onboarding

**Complete and accepted locally.** The owner confirmed 12/12 manual checks, listed separately from automated and engineering browser evidence in the onboarding report. Public Login offers Try Interactive Demo. A route-scoped demo workspace provides the five existing financial components. Demo access is separate from authentication and real sessions take priority. The shell explains fictional data and persistence. Reset restores the original anchor, while Exit, Sign In and Create Account invalidate the current demo before navigation. Real login from another tab closes the demo and opens the real Dashboard. Account routes retain their real authorization and demo edits are never transferred.

The optimized production-route browser run showed zero BetAware API requests for demo entry, navigation, CRUD, reports, refresh, reset and exit. The separate isolated real-account browser run passed. The Angular suite passed 287/287, including 14/14 Stage 4 tests and 193/193 in each of UTC, Europe/Sofia, America/New_York and Asia/Tokyo. No tests failed or were skipped in the final runs. Both Bun audits had zero findings. The Stage 3 financial sources were unchanged and the actual isolated API parity rerun matched 26 datasets, 178 responses and 53,272 fields. Existing Backend regression evidence remains 174/174.

The production build passed. Initial JavaScript increased from 294,993 to 297,786 raw bytes (+2,793, about 0.95%). The raw initial Angular total, including CSS, increased from the accepted Stage 3 build at 308.38 kB to 311.17 kB. The previously quoted 308.50 kB came from the Stage 2 build. The 24.88 kB demo route chunk keeps the catalogs and financial projections lazy. The CSP stylesheet-handler hash is unchanged, and the local enforced browser flow reported no CSP violations. The Backend NU1902 findings remain open for Stage 7, with disposition required before production deployment. At Stage 4 closeout, Stage 5 navigation and Stage 6 responsive and accessibility work were pending. [Stage 4 engineering evidence and local acceptance procedure](docs/v1.6-demo-onboarding.md)


### v1.6 Stage 5 — Navigation improvements

**Complete and accepted locally.** The owner confirmed 14/14 manual checks, recorded separately from automated and engineering browser evidence. A shared desktop sidebar and mobile drawer present the same Workspace links. The bottom Account section shows the current display name, Unicode initials or a decorative fallback icon, a link to My Account and Sign Out. The demo section identifies Demo User and retains the Stage 4 actions and persistence disclosure. Short navigation containers scroll. Escape restores the opener, route selection focuses the destination heading, and demo confirmations close the drawer before opening.

Concurrent real profile reads share one request through the existing session-bound account service. Successful name updates appear in the sidebar, mobile drawer and Dashboard without refresh. Late responses from earlier sessions cannot update the current profile. The optimized loopback browser runs recorded one initial Profile GET shared by the shell and Dashboard, one Profile GET for each separate My Account visit, zero Profile GETs on return to Dashboard and zero demo API requests or CSP reports.

Angular passed 299/299, including 12 new tests. The targeted suite passed 61/61 and the expanded timezone suite passed 213/213 in each of UTC, Europe/Sofia, America/New_York and Asia/Tokyo. Final runs had no failures or skips. Both Bun audits found zero issues. The production build increased from 311.17 kB to 320.35 kB raw initial JavaScript and CSS (about 2.95%). The demo catalog and projections still load lazily in the 25.98 kB demo chunk. The stylesheet-handler CSP hash is unchanged. The accepted Stage 4 parity evidence and Stage 3 Backend 174/174 result are retained. The financial algorithms, catalog fixtures, Backend, dependencies, migrations and CI are unchanged.

The Backend NU1902 findings on Identity 10.0.3 remain open for Stage 7. At Stage 5 closeout, the Stage 6 responsive and accessibility review was pending. [Stage 5 engineering evidence and local acceptance procedure](docs/v1.6-navigation-improvements.md)

### v1.6 Stage 6 — Responsive Design & UX

**Complete and accepted locally.** The owner confirmed 7/7 desktop checks and 10/10 physical iPhone Chrome Demo checks, for 17/17 total. Stage 6 increased the affected Transactions and investment horizon controls to 44 CSS px at tablet widths without moving the navigation breakpoint. Password recovery now presents a 44 px Leave Demo control with visible focus and safely focused modal actions. The Transactions table exposes a named, focusable scroll region. The existing financial behavior, account state, session isolation, and Backend are unchanged.

Angular passed 300/300, one net additional test over Stage 5, with 125/125 targeted checks and 214/214 in each of UTC, Europe/Sofia, America/New_York and Asia/Tokyo. The final runs had zero failures or skips. The production and isolated acceptance builds passed. The full and production Bun audits found zero issues across 526 and nine checked packages respectively. Initial assets remain 320.35 kB raw and 90.06 kB estimated, including 306,966 initial JS bytes. The demo route chunk remains 25.98 kB and lazy. The displayed bundle sizes match Stage 5. Updated lazy-loaded templates and styles changed asset contents. The stylesheet-handler CSP hash is unchanged. The optimized local browser runs observed no page-wide horizontal overflow in the tested matrix, no demo API requests or CSP reports, and no console warnings or errors in the checked flows. Backend 174/174 and the 26-dataset financial parity comparison remain retained prior evidence.

The owner confirmed actual 200% browser zoom and reduced motion on desktop, plus VoiceOver, increased system text, native date controls and both orientations on iPhone Chrome in Demo. The 640 CSS px Chromium check was a reflow approximation. The owner initially reported difficulty signing in to the local test account and later confirmed all manual checks passed. The cause was not established.

Stage 6 used a static Demo-only Wi-Fi listener. The real API and PostgreSQL remained reachable only from the Mac. **Mandatory Stage 8 production acceptance gate.** On a physical iPhone using the actual HTTPS production candidate, verify real-account Login, My Account, display-name editing, immediate avatar and profile synchronization, account navigation, Sign Out, and relevant VoiceOver and responsive behavior. The owner explicitly deferred these checks. They remain open.

At Stage 6 closeout, Stage 7 was awaiting separate owner approval. The carried-forward NU1902 findings for `Microsoft.AspNetCore.Identity.EntityFrameworkCore` and `Microsoft.Extensions.Identity.Core` 10.0.3 remain open. Stage 7 must assess affected versions, advisory applicability, exploitability in BetAware, compatible patched versions, upgrade scope and required regression testing. Dependency changes require separate owner approval. [Recorded advisory GHSA-47j5-f64q-w7xc](https://github.com/advisories/GHSA-47j5-f64q-w7xc). [Stage 6 engineering evidence and owner checklist](docs/v1.6-responsive-ux.md)

### v1.6 Stage 7 — Testing and Security Review

**Stage 7 is complete and accepted locally.** Phase A confirmed NU1902 / CVE-2026-136581 and identified NU1903 / CVE-2026-133289. Phase B updates only the direct `Microsoft.AspNetCore.Identity.EntityFrameworkCore` reference to 10.0.16 and uses verified .NET SDK 10.0.405 and shared runtimes 10.0.16. Both NuGet graphs and the examined patched runtime package identities have zero advisory matches. No new migration is needed. The local Linux amd64 Docker candidate passed liveness and readiness, and an isolated pre-existing database preserved user hashes, account tokens, encrypted Data Protection keys and transaction history.

Phase B passed 174/174 Backend and 300/300 Angular (474/474 combined), with zero failures or skips in final executions. Expanded timezone validation passed 214/214 per zone in UTC, Europe/Sofia, America/New_York and Asia/Tokyo. The patched local API matched all 26 financial datasets, 178 API responses and 53,272 fields with exact monetary strings. Both Bun audits were clear. All 31 Angular production artifacts match Stage 6. Demo browser testing observed no API traffic or CSP violations. The 500-row cold-readiness slowdown from the first benchmark comparison did not recur in the controlled rerun. The owner confirmed 10/10 Stage 7 manual checks. Cumulative owner acceptance is 63/63 (Stage 3 10/10, Stage 4 12/12, Stage 5 14/14, Stage 6 17/17, Stage 7 10/10). The owner checks are separate from the automated suites and Codex browser checks. See the [security and validation report](docs/v1.6-testing-security-review.md).

The local acceptance startup blocker was an isolated PostgreSQL instance left running after the API and both clients stopped. The launcher refused to start a second instance. After a normal stop of that isolated database, the same database and synthetic account were restored and browser checks passed. The original login failure remains unexplained. Recovery changed only the temporary local environment.

At Stage 7 closeout the deployed Render runtime and hosted CI were pending verification. Stage 7 Phase B was local. The subsequent deployment evidence and closure of the deferred real-account physical iPhone acceptance gate are recorded under Stage 8 below.

### v1.6 Stage 8 — Production deployment and acceptance

**Stages 1–8 are complete.** The Stage 8 candidate `c3bb66ba1b1bc50c299735580240680a2facdf36` was published by fast-forward and is Live on both Render services. API deployment `dep-dcf6ikh5efls73ecbmsg` used Auto-Deploy. Angular deployment `dep-dcf6n840916s73a2targ` was performed manually by the owner after a temporary mixed-version interval. Both services retain After CI Checks Pass. The recurring Angular Auto-Deploy issue remains unresolved.

Exact-SHA hosted CI passed 174/174 Backend and 300/300 Angular tests, 474/474 combined, and 78/78 in each of four timezone runs. Expanded local Stage 7 coverage remains 214/214 per zone. The public Angular build matched 31/31 artifacts by SHA-256. API health, anonymous authorization, CORS, enforcing CSP and the expected security headers passed. Production Demo browser checks showed zero observed API requests and no CSP violations in the tested flows. Render build evidence ties the API to patched .NET and ASP.NET Core 10.0.16 and Identity EF Core 10.0.16. Direct inspection of loaded production assemblies remains unconfirmed.

On December 14, 2026 the owner confirmed the exact post-deployment Neon target, expected schema, five migrations and one encrypted key row with zero plaintext, unencrypted, revocation or unexpected rows. No new migration was required. The owner verified Neon and Mailjet stayed within free quotas. The latest evidence records $0.00 in additional infrastructure charges.

The owner accepted **10/10 Desktop** and **10/10 physical iPhone Chrome** production checks, including the deferred real-account mobile check. Production acceptance is **20/20**, local acceptance is **63/63** and cumulative acceptance is **83/83**. [Stage 8 production deployment and acceptance record](docs/v1.6-production-deployment.md)

### v1.6 Stage 9 — Official release

**Phase A prepared locally.** Stages 1–8 remain complete and production acceptance is recorded above. v1.5.0 remains the latest official release. Publishing the final documentation commit, creating and publishing the annotated v1.6.0 tag, and publishing the GitHub Release await separate owner approval. [Release documentation and proposed English release notes](docs/v1.6-release.md)

## BetAware v1.7.0 — Financial Goals & What If Simulator

**Official stable release: v1.6.0.** GitHub Latest and the annotated tag were independently verified. Release commit and actual remote main: `597803db38a9f16d2a712f32ba4ef8e4a2492d4e`. Annotated tag object: `2104cbd81570ec3f59d59bcb3688c9dede495b4a`. The v1.6 Stage 9 entry above records the historical Phase A checkpoint. [Published release](https://github.com/LMilenov/BetAware/releases/tag/v1.6.0)

The owner authorized v1.7 development and approved all eight product and technical decisions. **Stage 1 is complete and the finalized specification is authoritative.** The isolated branch is `codex/v1.7-financial-goals-what-if`, at `$HOME/.codex/worktrees/v17-financial-goals/BetAware`, based on the exact v1.6 release commit. Prior v1.6 tests, production artifacts, acceptance evidence and operational limitations remain in force as baseline evidence. Stage 1 changed documentation only. [Final specification and Stage 2 plan](docs/v1.7-financial-goals-what-if-specification.md)

Approved roadmap:

1. Technical Audit & Specification.
2. Financial Goals — Backend.
3. Financial Goals — Frontend.
4. What If Simulator — Financial Engine.
5. What If Simulator — Frontend.
6. Dashboard & Demo Integration.
7. Responsive Design & Accessibility.
8. Testing & Security Review.
9. Production Deployment.
10. Official v1.7.0 Release.

### v1.7 Stage 2 — Financial Goals Backend

**Stage 2 is complete and accepted locally.** Backend implementation and automated verification passed. The owner ran the local API acceptance script against isolated PostgreSQL with synthetic accounts and accepted 15/15 checks. These are separate from the automated suite and future browser and production acceptance. The dedicated API and PostgreSQL listeners were already stopped at closeout. The temporary evidence and database files were preserved.

Stage 2 adds the owner-scoped Financial Goals and contribution APIs, the standalone goal summary endpoint, strong version preconditions, replay protection and a scrubbed deletion marker. The additive EF migration is `20261214140436_AddFinancialGoals`. Fresh migration, upgrade from the five v1.6 migrations with synthetic data, Down and re-Up passed on isolated PostgreSQL 17.11. The verified local schema has six migrations. Production remains on the five-migration v1.6 baseline. The existing user hashes, transactions, catalog rows and encrypted Data Protection fixture were preserved.

All **211/211 Backend cases passed** with zero failures and skips, including 174 existing and 37 new cases. Restore, Debug, Release, publish and EF pending-model verification passed. Debug and Release had zero warnings or errors. The existing `dotnet-ef 10.0.8` produced its expected version-age warning against EF Core `10.0.16`. The direct and transitive NuGet audit reported no vulnerable packages. Angular 300/300 is retained v1.6 evidence. Actual GitHub main and production were unchanged. The official stable release remains v1.6.0. [Engineering evidence and owner acceptance](docs/v1.7-financial-goals-backend.md)

### v1.7 Stage 3 — Financial Goals Frontend

**Stage 3 is complete and accepted locally. The owner confirmed 15/15 local browser checks, bringing cumulative v1.7 owner acceptance to 30/30 (Stage 2: 15/15, Stage 3: 15/15). Stage 4 was awaiting separate implementation approval at this checkpoint.** The real workspace supports the protected lazy `/financial-goals` route, authoritative EUR progress, goal and contribution management, history pagination and explicit replay/version conflict recovery. Dashboard, Demo and final Workspace navigation remain deferred under the approved roadmap.

Angular passed **348/348** (300 existing and 48 new), targeted coverage passed **48/48**, and all four timezone selections passed **126/126** each. Production build and full and production Bun audits passed. Raw initial JavaScript grew from 306,966 to 308,012 bytes (1,046 of the 10,240-byte growth limit). The route entry is 46,296 bytes, first route load is 93,315 bytes including shared code, and incremental lazy attribution is 54,511 bytes. The nominal remainder is 27,409 bytes of 81,920 and the combined budget must be remeasured after Stage 5 and integration. The stylesheet-handler CSP hash is unchanged. The accepted Backend 211/211 results were retained. No Backend, dependency, lockfile, CI or migration changes were made.

The engineering browser checks used the isolated API and desktop and mobile viewport emulation. Owner acceptance is recorded separately. Physical iPhone and VoiceOver remain Stage 7. The dedicated Angular, API and PostgreSQL processes were stopped via the approved procedure and their three loopback ports were verified free. The local database and test evidence were preserved. Production and actual GitHub main remain unchanged and v1.6.0 is still the official stable release. [Engineering evidence and owner acceptance](docs/v1.7-financial-goals-frontend.md)

### v1.7 Stage 4 — What If Simulator Financial Engine

**Stages 1–4 are complete. Stage 4 is accepted locally.** The owner ran the acceptance script and confirmed **16/16** API and engine checks. Cumulative owner acceptance is **46/46** (Stage 2: 15/15, Stage 3: 15/15, Stage 4: 16/16). The authenticated, owner-scoped historical-baseline endpoint reports exact EUR loss and win totals for 12 completed calendar months, explicit data-quality counts and baseline availability. The pure Angular-side TypeScript engine uses BigInt cents for projections and anchored calendar dates for goal completion. Stage 4 adds no UI, route, persistence, Dashboard or Demo integration.

Verification passed **228/228 Backend** (17 new), **407/407 Angular** (59 new) and **224/224 tests in each of four timezones**. The production builds and publish passed, the Angular output matched all 32 prior browser files by SHA-256, dependency audits had zero findings and EF reported no pending model change. An independent 100-case financial oracle passed. The owner-scoped query executed one aggregation and the slowest preliminary engine P95 was 0.086 ms. The isolated acceptance runner previously passed **16/16 engineering checks**. That run and the independent financial oracle are separate from the owner's API and engine acceptance. The suite inventory is **635 unique cases**, up 161 from v1.6 (54 Backend and 107 Angular). The dedicated API and PostgreSQL services were stopped after process identity checks. Both loopback ports were verified free, and the isolated database, logs, measurements and protected synthetic credentials were preserved. Integrated bundle measurements remain due in Stages 5 and 6. Stage 5 implementation awaits separate owner approval. Production remains on the five-migration v1.6.0 baseline. [Engineering evidence and local acceptance instructions](docs/v1.7-what-if-financial-engine.md)

### v1.7 Stage 5 — What If Simulator Frontend

**Stages 1–5 are complete and accepted locally.** The owner confirmed **16/16** Stage 5 browser checks. Cumulative owner acceptance is **62/62** across Stages 2–5 (15/15, 15/15, 16/16, 16/16). The protected lazy `/what-if` route uses the accepted Stage 4 engine and historical and goal-list APIs. It supports Historical and Manual inputs, three temporary scenarios, the SVG projection and exact accessible table, and optional goal estimates. Dashboard, Demo and permanent Workspace navigation remain Stage 6.

Angular passed **432/432** (25 new), targeted checks passed **27/27**, and four timezone runs passed **249/249** each. Production builds and both Bun audits passed. Backend **228/228** and independent financial verification **100/100** are retained Stage 4 evidence. The inventory is **660 unique tests**, up 186 from v1.6.0 (54 Backend and 132 Angular). Local Chromium smoke checks passed against the isolated real API, including account isolation and all baseline states. Changing scenario inputs or selecting an already loaded goal added zero API requests. The engineering browser run and automated suites are separate from the owner acceptance.

Initial JS is 308,099 bytes, up 1,133 against the 10,240-byte limit. Deduplicated net lazy growth is 77,360 raw bytes, with a conservative carry-forward of 78,153 against 81,920, leaving a conservative 3,767 bytes. CSP hash is unchanged. The slowest pure-engine P95 is 0.104 ms and local Angular/SVG DOM update P95 was 4.5 ms, excluding full paint. The dedicated Angular, API and PostgreSQL listeners were identified, stopped and verified free. The local database, protected synthetic account file and verification evidence were preserved. The six-migration local schema is unchanged. Stage 6 requires separate implementation approval and an integrated bundle remeasurement. Production remains on v1.6.0. [Engineering verification and owner checklist](docs/v1.7-what-if-frontend.md)

### v1.7 Stage 6 — Dashboard & Demo Integration

**Stages 1–6 are complete and accepted locally.** The owner confirmed **25/25** Stage 6 browser checks, separate from the engineering browser run and automated suites. The real and Demo workspaces share the Financial Goals and What If pages. Dashboard summaries are independent of transaction filters. The Demo ledger, schema 2 upgrade, deterministic seed and local baseline were exercised in Chromium, including zero Demo API requests, upgrade retry and independent copied tabs.

Angular passed **447/447** (15 new), targeted checks passed **234/234**, and four timezone runs passed **345/345** each. The actual local API and Demo adapter matched **172 normalized fields across 13 cases**. Production builds and both Bun audits passed. Backend **228/228** and independent financial **100/100** remain Stage 4 evidence. The inventory is **675 unique tests**, up 201 from v1.6.0 (54 Backend and 147 Angular). The maximum-byte snapshot restore P95 was **2.377 ms** and the pure simulation P95 was **0.088 ms**, within their approved local thresholds.

The original Stage 6 **NO-GO** remains historical evidence. Conservative incremental lazy JavaScript of **92,546 bytes** exceeded the original **81,920-byte** limit by **10,626 bytes**. On December 15, 2026 the owner explicitly approved a v1.7.0-only limit of **102,400 bytes**, leaving **9,854 bytes** with the same measured build and accounting method. Initial growth remains **5,706 of 10,240 bytes**, leaving **4,534 bytes**. All other thresholds and Angular build budgets are unchanged. [Owner-approved specification amendment](docs/v1.7-financial-goals-what-if-specification.md)

Confirmed cumulative acceptance is **87/87** across Stages 2–6 (15/15, 15/15, 16/16, 16/16, 25/25). The dedicated Angular, API and PostgreSQL services were identified and stopped. Their loopback ports were verified free and the temporary data, build and test evidence were preserved. Physical iPhone and VoiceOver remain Stage 7, and full security and performance assessment remains Stage 8. Stage 7 implementation requires separate owner approval. Production v1.6.0, Backend and migrations remain unchanged. [Engineering evidence and owner acceptance](docs/v1.7-dashboard-demo-integration.md)


### v1.7 Stage 7 — Responsive Design & Accessibility

**Stage 7 is complete locally under the owner-approved acceptance amendment dated December 15, 2026.** The engineering checkpoint preceded owner acceptance. Chromium exercised the real and Demo workspaces at all six prescribed viewport sizes. The candidate improves chart label readability, validation focus and form contrast, adds a surviving focus target after goal deletion during refresh, and announces a confirmed goal-completion transition. The exact numerical table, financial logic, API, security and Demo snapshot format are unchanged. Stage 8 awaits separate authorization and has not started.

On the earlier Stage 7 candidate, Angular passed **451/451** (four new), targeted tests **247/247**, and timezone selections **349/349** each in UTC, Europe/Sofia, America/New_York and Asia/Tokyo. Production build and both Bun audits passed. Backend **228/228**, independent financial verification **100/100**, and pre-Stage 7 cumulative acceptance **87/87** are retained evidence. Initial JS is **312,672 bytes** (5,706 growth), distinct lazy JS is **360,554 bytes** and conservative lazy growth is **93,740 bytes**, leaving **8,660** under the December 15 amended limit. CSP stylesheet-handler hash is unchanged. Local worst-series P95 values were **0.084 ms** (simulation), **1.929 ms** (snapshot validation) and **2.456 ms** (restoration/publication).

The 34-check Stage 7 plan originally included desktop, mobile viewport, physical iPhone Chrome and VoiceOver. The owner confirmed desktop **8/8**, mobile viewport **6/6**, and **14/14** primary Mac checks, then **5/5** additional focused checks for the accepted Dashboard button and heading fixes. On December 15, 2026, the owner waived the 10 physical iPhone Chrome and 10 iPhone VoiceOver checks for v1.7.0. All 20 were unexecuted. Cumulative Stages 2–7 acceptance is **101/101 executed primary checks out of 121 originally planned**. Physical iOS rendering, mobile keyboard, touch, safe areas and screen-reader behavior remain unverified. [Acceptance amendment and engineering evidence](docs/v1.7-responsive-accessibility.md)

The owner reported a gray Dashboard goal button and a possible sticky-heading obstruction. The follow-up shares the existing green primary button style and preserves the goal handoff. Chromium reproduced and verified the heading correction at 320, 390 and 1440 CSS px in both workspaces. Focused regression tests passed **236/236**, the full Angular suite passed **452/452**, and the production build passed. Initial JS growth is **5,784 of 10,240 bytes** (4,456 remaining), conservative lazy growth **94,238 of 102,400 bytes** (8,162 remaining), and the CSP stylesheet-handler hash is unchanged. The full inventory is **680 unique tests** (228 Backend and 452 Angular), up **206** from v1.6.0 (54 Backend and 152 Angular). All 181 tracked client files matched the final production build inputs byte for byte. [Dashboard follow-up and revalidation](docs/v1.7-responsive-accessibility.md#owner-feedback--dashboard-button-and-heading)

The dedicated Angular, API and PostgreSQL listeners were identified and stopped. Ports 63688, 63687 and 63686 were verified free, and the isolated synthetic database, restricted account file and engineering artifacts were preserved. No LAN exposure or production action took place. GitHub main and the official v1.6.0 tag remain unchanged. [Stage 8 verification plan, pending authorization](docs/v1.7-financial-goals-what-if-specification.md#stage-8-ordered-verification-plan--awaiting-authorization)

### v1.7 Stage 8 — Testing & Security Review

**Initial Stage 8 engineering checkpoint.** Candidate `3b6d3482812270fddea710eb345be5c802565c1d` passed **228/228 Backend**, **452/452 Angular**, **267/267 targeted Angular** and **349/349 in each of four timezones**. All builds and publish passed; EF model is current and the existing 10.0.8 tool warning remains against 10.0.16. Isolated PostgreSQL fresh/upgrade/Down/re-Up and contention passed, including a separate **1/1** supplemental test with the existing encrypted account-protection ring across the sixth migration. The repository test inventory is **680**, with zero new tracked tests.

Independent simulation **100/100**, seven real API goal datasets and combined financial parity of **93 compared observations / 1,017 fields** passed. Conservative initial/lazy growth is **5,784 / 94,238 bytes** under the respective 10,240 and 102,400 limits. Worst local P95: **0.089 ms** simulation, **1.925 ms** snapshot validation and **2.386 ms** restoration/publication. No unexpected Demo API traffic or CSP violations were observed. The Stage 7 physical iPhone/VoiceOver waiver remains in effect.

Fresh NuGet and both Bun audit feeds reported no findings. The separate upstream review identified Node 24.23.0 behind the 24.24.0 security release and Angular build advisories outside the exercised static-build paths. A separately approved Node patch and the authenticated financial rate-limit disposition are proposed before production; no security policy or dependencies were changed. At this checkpoint the 12 proposed owner checks awaited confirmation on the isolated loopback environment. Stage 9 production preflight, migration and the API-first/Angular-second publication remain separately authorized. GitHub main and v1.6.0 remain unchanged. [Evidence, findings and owner acceptance checklist](docs/v1.7-testing-security-review.md)

#### v1.7 Stage 8 — approved security remediation

On December 15, 2026 the owner approved the Node 24.x security patch, retaining Angular build after non-applicability review, and owner-scoped financial quotas. Node **24.24.0** was verified from the official release archive. Bun **1.4.5**, Angular build **21.2.27** and the frozen lockfile remain unchanged. The new clean build verifies both Angular advisories are outside the actual static-only output. The Backend uses separate **60 reads / 30 writes per minute** windows per authenticated owner, six ten-second segments, no queue, safe 429 and existing CORS/no-store. Observed leases did not supply Retry-After. Frontend preserves drafts and unresolved creation RequestIds without automatic retry.

Final Backend **232/232** and Angular **460/460** passed, with **275/275** targeted Angular and **357/357** per timezone. The financial oracle, **93 / 1,017** Real/Demo comparison, migration/atomicity checks and encrypted key-ring supplement passed on the updated candidate. Initial/conservative lazy growth is **5,784 / 95,010 B**, under the approved **10,240 / 102,400 B**. Worst local P95: simulation **0.090 ms**, snapshot validation **1.866 ms**, restore/publication **2.366 ms**. Actual browser 429 recovery, two-tab workflow, Real/Demo responsive matrix and CSP passed without unexpected real Demo API traffic.

**Stages 1–8 are complete locally.** The owner explicitly confirmed **12/12** Stage 8 checks (A1–A12). Primary owner acceptance is **113/113 executed out of 133 originally planned**. The 20 physical iPhone and VoiceOver checks remain waived and unexecuted for v1.7.0. The five successful Stage 7 focused checks are separate. No owner evidence was supplied for the optional quota script; the engineering quota tests and browser evidence are recorded separately.

The accepted test inventory is **692 unique repository tests** (232 Backend and 460 Angular), **218** more than v1.6.0 (58 Backend and 160 Angular). Independent evidence includes What If **100/100**, Financial Goals 21 states, seven Dashboard summaries, 93 Real/Demo observations and 1,017 exact fields, and a separate **1/1** encrypted key-ring check. The final candidate matched the tested source files. The EF tooling warning (dotnet-ef 10.0.8 vs EF 10.0.16) remains recorded.

The final dedicated Angular, API and PostgreSQL listeners were identified and stopped. Ports 63688, 63687, 63686, 63702 and 63701 were verified free. The synthetic databases, restricted credential file, builds, screenshots, migration SQL, logs and verification tools were retained. No production access or change took place during finalization. Production remains on v1.6.0. **Stage 9 awaits separate authorization**, beginning with read-only preflight. Revision A retains the stable frontend and Node 24.23.0. Only after A's hosted CI, verified API deployment and intermediate owner acceptance, and separate authorization, configure Angular Node 24.24.0 with Save only immediately before Revision B. The production restore window and deployed runtime and headers remain unverified for this release. [Stage 8 closeout and ordered Stage 9 plan](docs/v1.7-testing-security-review.md#stage-9-execution-plan--approval-required)

### v1.7 Stage 9.1–9.2 — production preflight and migration preparation

**Stage 9.1 accepted by the owner on December 15, 2026.** The accepted local candidate is `94b28afed9d5cda6f120110c89c57ac7e8576216`. Remote main and stable v1.6.0 resolve to `597803db38a9f16d2a712f32ba4ef8e4a2492d4e`. Hosted run 49243400327 passed both jobs. The owner confirmed the exact leading-tab Neon database (HEX `096265746177617265`), five EF history rows at 10.0.4, both new tables absent, compatible schema, encrypted key-ring markers and an available six-hour rolling restore window. The Render API was Live at `597803d` via Auto-Deploy. The stable Angular configuration and Live state were owner-confirmed. Its fresh exact Live SHA and the loaded API runtime patch remain for the publication checkpoint. Both services retain After CI Checks Pass. Current capacity, Mailjet evidence and recovery limitations are captured in the deployment report.

**Stage 9.2 prepared and verified locally before separate migration authorization.** The guarded SQL preserves the exact EF Up body for `20261214140436_AddFinancialGoals`. All ten required scenarios passed on disposable PostgreSQL 17.11 with TCP disabled, including rollback before COMMIT, lock timeouts, preservation of synthetic records and equivalence to the original EF schema. Original EF SHA-256 `e4ce08be77373642cd18f589e4e4c1e097fbf728c932daced0477cac9d82f0bc`. Guarded SHA-256 `85f3291f091a38850ad2c396147a6d5ee4786b02c64c7558214981571c231bbd`. Fresh read-only checks and separate explicit approval are required before manual execution. [Production deployment engineering report](docs/v1.7-production-deployment.md)

#### v1.7 Stage 9 — production migration verified

The owner separately authorized and manually executed the guarded `20261214140436_AddFinancialGoals` migration after verifying SHA-256 `85f3291f091a38850ad2c396147a6d5ee4786b02c64c7558214981571c231bbd`. The fresh production check was `2026-12-15T14:40:16.529822Z`. Post-verification at `2026-12-15T14:44:45.522003Z` confirmed six unique EF history entries, both new tables empty, all thirteen constraints validated and all five indexes valid and ready. Existing user, transaction, catalog and key-ring aggregates matched before and after. These checks do not establish byte-for-byte production data preservation or key decryption. Public API and Angular checks passed against the migrated schema. No production database operation was performed by Codex. [Owner migration evidence](docs/v1.7-production-deployment.md#stage-9--owner-confirmed-production-migration)

**Revision A is verified locally** at `b3992bc1063b13e2934f269d5ec14a507dce81ae` on `codex/v1.7-revision-a`, parent `597803db38a9f16d2a712f32ba4ef8e4a2492d4e`. Its 26-file scope is limited to the exact accepted API and API.Tests trees. The stable Angular/build/CI/Docker tree is unchanged. Backend 232/232, stable Angular 300/300, CI timezone selection 78/78 per zone, builds, publish, EF and dependency audits passed. Stable-client Chrome flows, persisted encrypted key ring, financial endpoints and isolated owner quotas passed. The stable build preserves exact bundle sizes and CSP hash. The artifact comparison records differences in generated JS names. No push or deploy. A separate push authorization is required. Revision B and the Angular Node transition remain unstarted. [Revision A evidence](docs/v1.7-production-deployment.md#stage-9--revision-a-verified-locally)


#### v1.7 Stage 9 — Revision A published, production acceptance blocked

The authorized dry run and fast-forward push succeeded. GitHub main is `b3992bc1063b13e2934f269d5ec14a507dce81ae`. Hosted run 49753488250 finished with Backend success and Frontend failure. The frozen frontend install completed. The full Bun audit reported moderate semver 7.7.4 and 6.3.1 findings for GHSA-rfgr-cjwv-66j6 and stopped the job before the production-only audit, tests and build. Render still shows API Live at `597803d` and Angular Live at `c3bb66b`, with After CI Checks Pass selected in both. The pre-push public Angular snapshot matched all 31 files of the local stable build by exact SHA-256. Revision A production acceptance is NO-GO pending a separately authorized response to the hosted audit. The production migration remains verified. Revision B and Stage 10 remain pending. [Deployment checkpoint and owner checklist](docs/v1.7-production-deployment.md#stage-9--revision-a-published-production-deployment-blocked)

#### v1.7 Stage 9 — local Revision A semver remediation

Commit `1e676f912dd740705c44ae6d51b11bc6e71a1fed` directly follows published Revision A. Targeted overrides resolve Angular Build and CLI to semver 7.8.6, with the compatible Babel paths locked at 6.3.2. Frozen install, both Bun audits, Angular 300/300 and 78/78 in each CI timezone passed. The production build preserved the CSP hash and all 31 public baseline artifact hashes. The isolated browser compatibility check passed with the accepted Revision A Backend. Hosted CI and production acceptance require a separately authorized push. Carry both fixed semver lines into Revision B during dependency reconciliation.

#### v1.7 Stage 9 — corrected Revision A deployed and accepted

GitHub main and both Render Live deployments now use `1e676f912dd740705c44ae6d51b11bc6e71a1fed`. Hosted run 49755636344 passed Backend and Frontend, including both Bun audits. Both services used Auto-Deploy with After CI Checks Pass preserved. The stable Angular build retains Node 24.23.0 and Bun 1.4.5. Public API health, anonymous authorization, CORS and security headers passed. All 31 Angular artifacts matched the prior public and local stable builds exactly and the enforcing CSP hash matched. The production browser verified anonymous route protection and Interactive Demo. The owner confirmed all 10/10 production acceptance checks for this exact revision. [Deployment evidence and checklist](docs/v1.7-production-deployment.md#stage-9--corrected-revision-a-deployed)


The API runtime stage uses `mcr.microsoft.com/dotnet/aspnet:10.0`. Render confirmed successful production startup, readiness and a Live instance. The build SDK digest identifies the build stage. The exact loaded ASP.NET runtime patch and final runtime base image digest remain unverified. Angular still uses Node.js 24.23.0 as the temporary Revision A build pin with Bun 1.4.5. The approved Revision B target is Node.js 24.24.0, with semver 7.8.6 for Angular tooling and 6.3.2 for the Babel 6.x paths. Separate approval is required for Revision B preparation and the later Render and push actions. [Revision B execution plan](docs/v1.7-production-deployment.md#stage-9--revision-b-execution-plan)

#### v1.7 Stage 9 — Revision B local readiness

Revision B retains the accepted Revision A Backend and six migrations, uses the accepted v1.7 Angular implementation, and pins Node.js 24.24.0 with Bun 1.4.5 and the corrected semver 6.3.2 and 7.8.6 graph. Backend 232/232, Angular 460/460 and 357/357 per time zone passed. Frozen install, both Bun audits, the NuGet audit, the production build and both JavaScript budgets passed. Isolated real and Demo browser flows, snapshot migration/recovery, financial checks and 429 handling passed. The exact production build observed zero API requests during tested Demo flows. The iPhone and VoiceOver waiver is retained. [Verification and deployment sequence](docs/v1.7-production-deployment.md#stage-9--revision-b-local-verification)

#### v1.7 Stage 9 — Angular Node pin saved for Revision B

The owner separately authorized the Render update on December 17, 2026. The betaware-client service-level `NODE_VERSION` changed from 24.23.0 to 24.24.0 through **Save only**. Bun remains 1.4.5. Both services use After CI Checks Pass and retained the same Revision A Live deployments, with clear queues after saving. API liveness and readiness were HTTP 200 Healthy. The 31 public Angular artifacts matched accepted Revision A exactly. GitHub main remains `1e676f912dd740705c44ae6d51b11bc6e71a1fed`. Local candidate `8962b87f1ee561a3de65672b2ee6323c757220c8` is ready for separate push authorization. [Render transition evidence](docs/v1.7-production-deployment.md#stage-9--angular-node-version-saved-for-revision-b)

#### v1.7 Stage 9 — Production Deployment complete

GitHub main and both Render Live deployments use `8962b87f1ee561a3de65672b2ee6323c757220c8`. Hosted run 50000683623 passed both jobs and Render Auto-Deploy used After CI Checks Pass. The Angular build used Node.js 24.24.0 and Bun 1.4.5. Public API health, anonymous authorization, CORS and security headers passed. All 37 Angular artifacts match the verified candidate by exact path and SHA-256, with both JS growth budgets and enforcing CSP verified. Public browser checks passed protected routing, Demo Goals and What If, with the expected 30.18 EUR computed value and zero observed BetAware API requests in the tested Demo states. Render showed USD 0.00 unbilled after deployment. [Deployment evidence](docs/v1.7-production-deployment.md#stage-9--revision-b-deployed)

**Stage 9 is complete within the approved scope.** The owner confirmed **15/15** production checks for Revision B at `8962b87f1ee561a3de65672b2ee6323c757220c8` and accepted Stage 9. Combined production owner acceptance is **25/25** (Revision A **10/10**, Revision B **15/15**). These results are separate from CI, engineering browser checks and artifact verification. The physical iPhone and VoiceOver waiver remains in effect. The waived checks remain unexecuted and are outside the 25/25 total. The exact loaded ASP.NET runtime patch and final runtime base image digest remain unverified.

### v1.7 Stage 10 — Phase A local release preparation

The owner authorized local release preparation and one documentation-only commit based directly on accepted production Revision B `8962b87f1ee561a3de65672b2ee6323c757220c8`. The final README, release record and proposed English GitHub release notes describe the verified deployment and its limitations. The documentation push, annotated tag and stable Latest GitHub Release await separate approvals. The published v1.7.0 release remains pending. [Release record and publication gates](docs/v1.7-release.md)

## BetAware v1.8.0 — Visual Refresh & UI Improvements

The owner identified v1.7.0 at `9ac24835a00202024a071069bfb880651d0d3246` as the released baseline, superseding the earlier release-preparation status. The isolated `codex/v1.8-visual-refresh` worktree contains the local presentation candidate. The owner approved the visual design, confirmed that existing functionality continues to work as expected and reported **15/15 passed local manual acceptance checks**. The accepted application commit is `65e83265db41125578c5fdc6cf607f10453dc508`. The owner separately authorized its production deployment.

Local engineering verification passed **232/232 Backend** and **462/462 Angular** tests, including 462/462 Angular in each of four time zones. The production build and dependency audits passed. Local Chrome comparisons cover 13 screens at six widths with 52 before/after images. The v1.7 device waiver applied only to v1.7. [Visual refresh engineering and verification](docs/v1.8-visual-refresh.md)

Both hosted jobs succeeded on the accepted SHA in [GitHub Actions run 50262091453](https://github.com/LMilenov/BetAware/actions/runs/50262091453). Both Render services went Live on that SHA via Auto-Deploy with After CI Checks Pass. Of the 37 public artifacts, 35 matched exactly and all 37 matched after normalizing generated Inter URLs and the resulting stylesheet filename. API health, anonymous authorization, CORS, enforcing CSP and security headers passed. The observed Demo resources contained zero BetAware API requests. Render showed USD 0.00 unbilled after deployment.

The owner confirmed **9/9 main production checks** and separately confirmed successful **physical iPhone and VoiceOver checks** within the agreed checklist. This completes production acceptance within the tested scope. The results are separate from the 15/15 local manual checks and establish no full WCAG certification. The final documentation is prepared locally. Its push, annotated tag and stable GitHub Release await separate authorization. [Final release record](docs/v1.8-release.md)

## BetAware v1.9.0 — Smart Insights

The official stable baseline is v1.8.0 at `445f4b2e8a264f4858624491d54fa755689b3414`. Local implementation and QA are authorized in `codex/v1.9-smart-insights`. Production deployment and release publication require separate approval. See the [technical specification](docs/v1.9-smart-insights-specification.md) and [engineering checkpoint](docs/v1.9-smart-insights.md).

Stages 1–7 are locally implemented and verified within the engineering scope. The isolated candidate passed 233/233 Backend tests, 475/475 Angular tests and 230/230 selected date-sensitive tests in each of four time zones. Build and dependency audits passed, no model changes or migrations were introduced, and both JavaScript growth budgets passed. Real and Demo workspaces share a deterministic engine over bounded aggregate inputs. The owner subsequently confirmed all local functional acceptance checks. Visual feedback led to a focused refinement of Dashboard Smart Insights, its full page and Monthly Recap in both workspaces. The refined candidate passed 480/480 Angular tests, a fresh production build and both bundle budgets. Backend evidence remains 233/233. The owner accepted the design and confirmed **9/9 focused visual checks** in addition to the earlier functional acceptance. The final evidence is 233/233 Backend and 480/480 Angular tests, 713 combined. Physical iPhone, VoiceOver and OS-level reduced-motion checks remain due during production acceptance. [Engineering evidence and acceptance instructions](docs/v1.9-smart-insights.md)

### v1.9 Phase C local acceptance

The owner authorized one local implementation commit, read-only production preflight, local Backend-only Revision A preparation and a plan for Revision B. The accepted implementation is frozen on `codex/v1.9-smart-insights`. The Backend-only candidate `ddb4882beb5c5e4f3b9b28e280d01f2f6147d90f` on `codex/v1.9-revision-a` is a direct child of v1.8.0 at `445f4b2e8a264f4858624491d54fa755689b3414`. Its seven files are identical to the accepted v1.9 Backend and test changes. Fresh verification passed 233/233 Backend tests, 462/462 tests for the unchanged v1.8 Angular client, both builds, Release publish, EF model check and local API compatibility. Frozen install, both Bun audits and the transitive NuGet audits passed.

Read-only preflight confirmed the expected GitHub main and Latest v1.8.0, clear Render queues, After CI Checks Pass, Node.js 24.24.0 and Bun 1.4.5, public health and the current v1.8 artifact inventory. The fresh v1.8 build matched all 37 served artifacts exactly, including enforcing CSP and the four established security headers. Render Hobby showed USD 0.00. The owner confirmed the fresh read-only Neon inventory at `2026-12-21T15:20:46.761790Z`. The target matched exactly (database HEX `096265746177617265`), all six migration IDs and product versions matched production history, and the latest entry is `20261214140436_AddFinancialGoals` at EF Core `10.0.16`. The candidate introduces no migration. No production writes, deployments, configuration changes or pushes occurred.

Production preflight is accepted. The owner separately authorized a normal fast-forward push of exact Revision A `ddb4882beb5c5e4f3b9b28e280d01f2f6147d90f` and automatic deployment after hosted CI. The guarded dry-run and normal fast-forward push succeeded. Actual GitHub main and the clean Revision A worktree both point to the approved SHA. [Hosted CI run 50834255654](https://github.com/LMilenov/BetAware/actions/runs/50834255654) passed on the exact SHA with 233/233 Backend tests, 462/462 Angular tests and 80/80 tests per CI timezone. Full and production Bun audits reported zero findings. Revision B and the pending physical iPhone, VoiceOver and OS-level reduced-motion checks follow the approved Backend-first plan. [Preflight, acceptance and rollback plan](docs/v1.9-smart-insights.md#phase-c-production-preflight-and-revision-a).


### v1.9 Revision A production verification

Render API Auto-Deploy succeeded and is Live at `ddb4882beb5c5e4f3b9b28e280d01f2f6147d90f`. Angular remains Live at the stable `65e83265db41125578c5fdc6cf607f10453dc508` revision. Both services retain After CI Checks Pass. The API health endpoints returned HTTP 200 Healthy. Smart Insights, Dashboard and My Account profile returned anonymous 401 Bearer with no-store. Smart Insights CORS allowed the Angular origin and denied an unrelated origin, and the authorized-header preflight returned HTTP 204. All 37 Angular artifacts match the fresh stable build by exact SHA-256. Enforcing CSP, its stylesheet-handler hash and all four existing security headers match. Protected routing and public Interactive Demo navigation and exit passed. Render Hobby showed USD 0.00 unbilled. No production database operation, configuration change or manual deployment was performed.

**Revision A production acceptance is complete.** The owner confirmed **10/10** production acceptance checks for `ddb4882beb5c5e4f3b9b28e280d01f2f6147d90f`. This is owner-confirmed evidence. Production owner isolation, actual quota and exact loaded ASP.NET runtime patch were not independently exercised or established. The accepted local PostgreSQL security and compatibility evidence is retained. Revision B still requires separate approval. [Deployment verification and owner checklist](docs/v1.9-smart-insights.md#revision-a-production-verification).


### v1.9 Revision B preparation blocked by the frontend build-chain audit

The local `codex/v1.9-revision-b` worktree is based directly on `ddb4882beb5c5e4f3b9b28e280d01f2f6147d90f`. Its complete Angular source matches the accepted full implementation at `626039b4367dd988be02e90a88da577bcd2babac`. Backend, API.Tests, migrations, CI and dependencies are unchanged. GitHub main and Render API remained on Revision A. Render Angular remained on `65e83265db41125578c5fdc6cf607f10453dc508`, both deployment queues were clear and After CI Checks Pass was enabled. Health, authorization, CORS, enforcing CSP, four security headers and the 37 stable public artifacts passed read-only checks. Render Hobby showed USD 0.00 unbilled. The owner-confirmed six-migration inventory still applies.

Node.js 24.24.0 and Bun 1.4.5 reproduced the locked installation. The refreshed full Bun audit failed with High advisory [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84) for `parse5@8.0.1` on development paths. Production-only Bun audit and both transitive NuGet audits returned zero findings. Fresh Backend restore, Debug, Release, publish and EF pending-model verification passed. Revision A's 233/233 Backend tests remain valid retained evidence against the identical source. The accepted full v1.9 Angular 480/480, prior 230/230 per-zone runs, bundle and 40-artifact evidence are retained. The Revision B frontend verification stopped at the failing gate.

The failed audit blocked publication at this checkpoint. The separately approved remediation and final local verification are recorded below. Physical iPhone, VoiceOver and OS-level reduced-motion checks remain due during production acceptance. [Revision B checkpoint](docs/v1.9-smart-insights.md#revision-b-initial-audit-checkpoint)


### v1.9 Revision B security remediation and local candidate

The owner separately approved `parse5 8.0.1 → 8.1.1` and the required nested `parse5/entities 8.1.0 → 9.0.0`. The two entries in `client/bun.lock` are the entire dependency diff. The official npm package manifests and tarball SHA-512 digests were independently verified. Frozen install used Node.js 24.24.0 and Bun 1.4.5. The full Bun audit went from one High finding to zero across 526 packages. The production-only audit remained clean across nine packages. Angular, jsdom, both semver security pins and the CI/build configuration remain unchanged.

Fresh verification passed **480/480 Angular** tests, **235/235** selected tests in each of four time zones, the production build and the Real/Demo browser smoke checks. There were zero observed BetAware API requests during the tested Demo flow. **All 40 SHA-256 artifact hashes and paths match** the accepted pre-remediation build. Initial JS is **313,234 B** and distinct lazy JS is **393,319 B**, up **210 B** and **25,906 B** versus v1.8. The 25-month benchmark measured **0.020792 ms P95** over 1,500 warm cases. The enforcing CSP stylesheet-handler hash is unchanged. The accepted Backend is byte-identical and retains **233/233** local and hosted tests, successful builds/publish, EF model check and zero NuGet findings.

The local Revision B candidate is the direct child of `ddb4882beb5c5e4f3b9b28e280d01f2f6147d90f` on `codex/v1.9-revision-b`. The complete implementation matches the accepted source and architecture. Fresh read-only preflight confirmed GitHub main and Render API on Revision A, Angular on stable `65e83265db41125578c5fdc6cf607f10453dc508`, clear queues, After CI Checks Pass, API health and all 37 stable public artifacts. **GO for separate approval to publish Revision B.** Physical iPhone, VoiceOver and OS-level reduced-motion checks remain due during production acceptance. [Verification, artifact inventory and owner checklist](docs/v1.9-smart-insights.md#revision-b-verified-local-candidate)


### v1.9 Revision B production deployment

On 2026-12-22, the authorized normal fast-forward push advanced GitHub main from Revision A `ddb4882beb5c5e4f3b9b28e280d01f2f6147d90f` to the exact approved Revision B `20c34951264979a2874fc938e632eae700c3f93f`. The dry-run and post-push remote read passed. [Hosted CI run 51020295003](https://github.com/LMilenov/BetAware/actions/runs/51020295003) passed with **233/233 Backend**, **480/480 Angular** and **80/80 tests per hosted timezone**. The previously verified expanded local total is **235/235 per timezone**. Hosted full and production-only Bun audits and Render frontend audits showed zero findings. The verified NuGet results and six-migration inventory remain applicable.

Both Render services went Live at `20c34951264979a2874fc938e632eae700c3f93f` through Auto-Deploy. After CI Checks Pass remained selected. Liveness and readiness returned HTTP 200 Healthy. Anonymous Smart Insights returned 401 Bearer with no-store. Expected CORS and frontend security headers passed. **40/40** public Angular artifacts matched exact local SHA-256 hashes, and the enforcing CSP stylesheet-handler hash matched. Public browser verification confirmed the signed-out redirect and the Demo Insights, Dashboard, Monthly Recap and goals-to-What If flows. No BetAware API requests were observed in the tested Demo browser resource inventory. Render Hobby showed USD 0.00 unbilled after deployment.

**Revision B production acceptance is complete.** The owner confirmed **16/16** checks, including physically testing on iPhone, using VoiceOver and checking the OS-level reduced-motion preference. The owner confirmed the final functional and visual scope. This is manual owner acceptance within the agreed checklist. The accepted rollback references are Angular `65e83265db41125578c5fdc6cf607f10453dc508` and Backend `ddb4882beb5c5e4f3b9b28e280d01f2f6147d90f`. Rollback and Phase D require separate owner authorization. [Verification and final acceptance checklist](docs/v1.9-smart-insights.md#revision-b-production-deployment)


### v1.9 Phase D local release preparation

Production acceptance is complete within the documented scope at Revision B `20c34951264979a2874fc938e632eae700c3f93f`. Owner-confirmed results are **10/10** for Revision A and **16/16** for Revision B. The device and accessibility confirmations apply to the agreed checklist. The technical record retains **233/233 Backend**, **480/480 Angular**, **713 combined**, **235/235 expanded local** and **80/80 hosted** tests per timezone, zero findings in both Bun audit graphs and the retained NuGet audits, and **40/40** exact production artifact matches. Install inputs, production CSP, the six migrations and the no-additional-expenditure outcome are preserved. Local build measurements are **313,234 B** initial JS, **393,319 B** distinct lazy JS and **0.021 ms** insight generation P95.

The refreshed read-only preflight confirmed actual GitHub main and both Render Live revisions on accepted Revision B, both exact-SHA hosted jobs successful, After CI Checks Pass still selected, public API health, security headers, enforcing CSP and all 40 public SHA-256 hashes. GitHub still lists v1.8.0 as Latest stable. There is no local or remote v1.9.0 tag or public GitHub Release. This phase prepares one local documentation-only commit directly on Revision B. The exact documentation push, annotated tag and stable Latest release each require separate authorization. [Release record and proposed English notes](docs/v1.9-release.md)
