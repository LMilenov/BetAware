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

## Production deployment

The following settings come from previous development sessions. The local review confirmed the API Dockerfile and the Angular production API URL. Current Render and Neon settings, service health, and production migration state have not been independently rechecked.

| Component | Historical configuration |
|---|---|
| Frontend | Render Static Site at https://betaware-client.onrender.com. Root directory `client`, build command `npm ci && npm run build`, publish directory `dist/client/browser`, SPA rewrite `/*` to `/index.html`. |
| Backend | Render Web Service at https://betaware-api.onrender.com. Docker-based deployment with production CORS configured for the frontend origin. |
| Database | Neon PostgreSQL in Frankfurt. The production schema was reported as migrated during prior work. |

Keep credentials, passwords, JWT secrets, and connection string values out of this document.

## Completed functionality

The repository contains user registration and login, JWT authentication, protected Angular routes, and gambling transaction CRUD. API queries scope transactions to the authenticated user. The Dashboard provides summary, monthly, and category statistics. The responsive, dark-themed interface includes Alternatives and Investments pages.

The Alternatives API has a database-backed catalog and Admin write endpoints. The Angular Alternatives page uses a static catalog and obtains the user's total losses from the Dashboard API. Admin catalog changes therefore do not appear on the Angular page.

Previous manual production testing reportedly confirmed registration, login, transaction creation, editing and deletion, Dashboard updates, Alternatives, and Investment Scenarios. These historical results do not replace future regression testing.

## Investment scenarios

| Scenario | Minimum amount | Illustrative annual return |
|---|---:|---:|
| Emergency Savings | 10 EUR | 0% |
| Savings Account | 50 EUR | 1.5% |
| Government Bonds | 100 EUR | 2.5% |
| Global ETF | 25 EUR | 6% |

All returns are illustrative and carry no guarantee. The startup seeder checks for existing scenario names before inserting records.

## Last development discussion

The user observed that with 5 EUR in total gambling losses, investment cards showed zero invested, zero estimated profit, and 5 EUR uninvested. The current formula buys whole units at each scenario's minimum amount. Since the lowest configured minimum is 10 EUR, the formula produces zero units for 5 EUR. The reported UI behavior has not been reproduced during the local review.

Proposed improvements include displaying the minimum required amount, explaining the zero projection, showing the amount needed to reach the minimum, and reviewing the minimum investment rules. Implementation awaits explicit approval.

## Known technical issues

The table distinguishes code findings from their potential effects. The local review did not execute builds, tests, or production checks.

| Area | Repository finding and potential impact |
|---|---|
| Login protection | Login calls `CheckPasswordAsync` directly and does not use the Identity lockout flow. No application-level rate limiting is configured for login or registration. External protections remain unverified. |
| Admin bootstrap | The seeder can assign `Admin` to an existing account matching the configured email without verifying the bootstrap password. Role creation and assignment results are ignored. Risk depends on production provisioning. |
| JWT session | JWTs are stored in `localStorage` and last seven days. The guard checks token presence, and Angular has no centralized expiry or HTTP 401 handling. Logout clears local state, and an issued token remains valid until expiry under the current API configuration. |
| Dashboard filters | Summary statistics honor the requested filters. Investment projections use all recorded losses, so filtered totals and projected investment budgets can differ. The monthly API also has a fixed default year of 2026. |
| Alternatives integration | The UI's static entries are disconnected from the backend catalog. The API response omits fields including ID, currency, image URL, and description that would support integration. |
| Transaction validation | DTOs enforce a minimum amount. Explicit checks for a supplied date, defined enum values, and note length are missing. Omitted enum values can fall back to their defaults. |
| Dates and time zones | Angular sends a calendar date as noon UTC. The API uses `DateTime.SpecifyKind` to label values as UTC without converting them. Date-only semantics, timezone offsets, and period boundaries need regression coverage. |
| Currency | Users, alternatives, and investment scenarios have currency fields. Transactions carry no currency, and projections perform no conversion. Mixed-currency inputs could yield misleading totals. |
| Seeders and startup | Startup seeders require a reachable database with the schema already in place. Scenario seeding uses a check-then-insert sequence without a unique name index, so concurrent starts could create duplicates. |
| Automated testing | Angular specs mostly check component and service creation. The root spec expects an obsolete scaffold heading, and some service specs lack HTTP test providers. No backend test project or GitHub Actions workflow was found. Runtime test outcomes remain unverified. |
| Query performance | Dashboard queries load transaction rows and aggregate in memory. Transaction listing is unpaginated. The schema snapshot has a user ID index and lacks a combined user ID and transaction date index. Measure query plans before adding indexes. |
| Docker build context | The Dockerfile uses `COPY . .` after applying Docker ignore rules. Those rules do not exclude general `.env` variants, so such files could enter the build context if present. |
| macOS artifacts | Three `.DS_Store` files are tracked, in the root, `API/`, and `API/DTOs/`. |
| Health checks and logging | The API registers no health endpoint. Logging configuration exists, while Render health check settings, log retention, and alerting remain unverified. |
| Data Protection | No explicit application-level Data Protection key persistence configuration was identified. Verify the hosting setup and whether any enabled or planned feature uses Data Protection across container restarts or instances. JWT signing uses a separately configured key. |

## Proposed development roadmap

This roadmap is a proposal awaiting approval as a final development plan.

1. Codex setup and project documentation.
2. Security and authentication improvements.
3. Business logic and investment scenario improvements.
4. Alternatives API integration.
5. Testing and performance.
6. Production hardening.

Obtain explicit approval before starting implementation of any roadmap item.

## Current development status

- Existing application deployed to production according to the project history.
- Codex connected to the local project.
- Initial read-only technical analysis completed.
- `AGENTS.md` and `PROJECT_CONTEXT.md` established locally.
- Application changes remain pending approval.

## Documentation rules

- Maintain this file as the persistent project context and update it after completed and approved development tasks.
- Distinguish historical information, verified repository facts, verified runtime behavior, and proposed improvements.
- Record discrepancies between the project history and the current repository explicitly.
- Mark tasks completed only when the work and required verification are complete.
