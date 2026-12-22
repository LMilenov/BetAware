# BetAware

BetAware is a full-stack gambling awareness application. It helps people record wins and losses, understand their financial activity over time, and compare recorded losses with everyday expenses and hypothetical investment outcomes.

[Try Interactive Demo](https://betaware-client.onrender.com) · [GitHub Releases](https://github.com/LMilenov/BetAware/releases) · [Screenshot gallery](docs/screenshots.md) · [Run locally](docs/local-development.md)

**Try it without an account.** Open BetAware and select **Try Interactive Demo** on the Login screen. The demo starts with 53 fictional transactions, and changes stay in your browser session.

![.NET 10](https://img.shields.io/badge/.NET-10-512BD4)
![Angular 21](https://img.shields.io/badge/Angular-21-DD0031)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-4169E1)
[![GitHub Actions CI status](https://github.com/LMilenov/BetAware/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/LMilenov/BetAware/actions/workflows/ci.yml)
[![Latest published GitHub release](https://img.shields.io/github/v/release/LMilenov/BetAware)](https://github.com/LMilenov/BetAware/releases/latest)

Alternative prices and investment projections are illustrative. Recorded losses provide a comparison amount, not money available to spend. The application is an educational portfolio project and does not provide financial advice or guarantee returns.

## Application preview

![Desktop Dashboard with recorded wins and losses, summary cards and monthly activity charts](docs/assets/screenshots/dashboard-desktop.png)

<p>
  <img src="docs/assets/screenshots/alternatives-mobile.png" alt="Mobile Alternatives with recorded losses, search and catalog filters" width="230">
  <img src="docs/assets/screenshots/navigation-mobile.png" alt="Mobile navigation drawer linking to Dashboard, Transactions, Alternatives and Investments" width="230">
</p>

Screenshots use synthetic data in the actual v1.3 application. See [all nine desktop and mobile captures](docs/screenshots.md).

## Features

| Area | What users can do |
| --- | --- |
| Dashboard | Review wins, losses, net result, win rate, monthly activity and category breakdowns for the same selected period. |
| Smart Insights | Explore completed-month financial trends, recorded activity, goal progress and a Monthly Recap. |
| Financial Goals | Set EUR targets, record and correct contributions, review progress and open What If with the goal’s remaining amount. |
| What If Simulator | Compare up to three hypothetical reductions using a manual budget or a historical baseline, with exact monthly values and optional goal estimates. |
| Transactions | Create, edit and delete personal records. Filter by category and calendar dates, and navigate results with cursor pagination. |
| Alternatives | Compare recorded losses with 24 illustrative EUR examples across eight categories. Search, filter by category or affordability, and sort by price. |
| Investments | Explore eight independent scenarios with selectable 1-, 5-, 10-, 25- and 50-year horizons. Each card updates independently. |

## Visual refresh

The v1.8 visual refresh established the current dark theme, green brand, logo and navigation. Dashboard, Transactions, Analytics, Alternatives and Investments share clearer financial values, tables, charts and category cues. Financial Goals makes progress and remaining amounts easier to scan, and What If gives its three scenarios distinct labels and line styles. Account, sign-in, registration, recovery and Interactive Demo use the same presentation patterns. Existing workflows, calculation rules and data contracts are preserved. [Visual refresh and verification](docs/v1.8-visual-refresh.md)

## Smart Insights

BetAware v1.9 brings Smart Insights to the Dashboard and a dedicated workspace page. Financial Trends, Activity Patterns and Goals & Opportunities use category-specific icons and colors. Monthly Recap compares completed months and shows recorded wins, losses and goal contributions. The featured goal links to What If with its remaining amount.

The same deterministic rules power authenticated and Interactive Demo views. The protected API returns owner-scoped aggregates, while Demo runs on fictional browser-session data. The feature uses no external AI service. Insights reflect recorded activity within the available periods. [v1.9 release record](docs/v1.9-release.md)

## Financial Goals and What If

Track manually recorded contributions toward a goal and see progress from the Dashboard. Goal summaries are independent of the Dashboard transaction period. Open **Model this goal** to carry the remaining amount into What If.

What If can use the average monthly net loss from the previous 12 completed calendar months or a manually entered baseline. View a projection chart and exact EUR values, then compare scenarios. Simulations stay on the page and do not record contributions. Projections are illustrative.

Both features are available in Interactive Demo with fictional data and browser-session storage. [v1.7 release record](docs/v1.7-release.md)

## Interactive Demo and navigation

- Add, edit and delete fictional transactions and see Dashboard, Analytics, Alternatives and Investments update. Refresh restores a usable browser-session snapshot, Reset restores the original sample data, and Exit ends the demo.
- Demo CRUD and reporting run locally. Real accounts keep their own authenticated records, with My Account and Sign Out grouped separately from Workspace links.
- Display-name changes update the profile and avatar immediately in the tested flows. Desktop and mobile navigation include improved focus handling, responsive controls and keyboard access. The owner verified selected VoiceOver flows on a physical iPhone in Chrome. [Production deployment and acceptance](docs/v1.6-production-deployment.md)

## Advanced Analytics

Advanced Analytics is available in production. It was introduced in the [v1.5.0 release](https://github.com/LMilenov/BetAware/releases/tag/v1.5.0). [Engineering and verification](docs/v1.5-analytics-release.md)

- Review recorded wins and losses, net result, transaction count, largest recorded loss and average monthly net loss.
- Choose the last 3, 6, 12 or 24 months, or apply a custom calendar date range. Period Comparison shows the preceding dates and changes in recorded totals.
- Explore the Monthly Financial Overview, Net Result Trend and Yearly Overview. Each visualization includes an expandable, keyboard-accessible data table with exact EUR values.
- The Analytics report includes deterministic observations based on the data it has loaded. The rules describe recorded activity and flag incomplete or unusable data.
- The report adapts to desktop and mobile layouts, with native date inputs and scrolling contained within charts and data tables.

## Account management and security

The live application includes My Account, display name synchronization, email verification, password recovery, and password changes that revoke older sessions. Mailjet handles transactional mail. Production acceptance verified that a pending verification link survived a Backend restart and that reusing the consumed link was rejected. [Engineering](docs/v1.4-account-management-engineering.md) · [Security](docs/v1.4-account-management-security.md) · [Release record](docs/v1.4-account-management-release.md)

## Technology stack

- **Backend** — C#, ASP.NET Core Web API on .NET 10, ASP.NET Core Identity, JWT bearer authentication, EF Core 10 and Npgsql.
- **Frontend** — Angular 21.2.25, TypeScript 5.9.3 and RxJS 7.8.2, with responsive layouts and native form controls. Frontend tooling uses Node.js 24.24.0 and Bun 1.4.5.
- **Data and delivery** — PostgreSQL 17, Docker, GitHub Actions, Render static-site and API hosting, Neon PostgreSQL and Mailjet for transactional email.
- **Tests** — xUnit for Backend tests, including integration tests with isolated PostgreSQL, and Vitest for Angular.

## Architecture

### Authenticated requests and Interactive Demo

```mermaid
flowchart TD
    Browser["Desktop and mobile browsers"]
    Frontend["Angular client"]
    Api["ASP.NET Core REST controllers"]
    Identity["Identity, JWT and authorization"]
    Demo["Demo reports and fictional records"]
    Storage["Browser sessionStorage"]
    Services["Transaction and reporting logic"]
    Data["EF Core and Npgsql"]
    Postgres["Neon PostgreSQL"]

    Browser --> Frontend
    Frontend -->|"Authenticated HTTPS requests"| Identity
    Frontend -->|"Interactive Demo"| Demo
    Demo --> Storage
    Identity -->|"Authorized requests"| Api
    Api -->|"User-scoped requests"| Services
    Identity --> Data
    Services --> Data
    Data --> Postgres
```

### Delivery

```mermaid
flowchart TD
    Repo["GitHub repository"]
    CI["GitHub Actions: build and test"]
    FrontHost["Render static site"]
    ApiHost["Render Docker web service"]
    Database["Neon PostgreSQL"]

    Repo --> CI
    CI -->|"Successful checks gate deployment"| FrontHost
    CI -->|"Successful checks gate deployment"| ApiHost
    ApiHost --> Database
```

Render builds the Angular and Docker services from the repository. The frontend and API are separate origins, with CORS configured for the Angular origin. [Detailed architecture and request flow](docs/architecture.md)

## Engineering highlights

- **API boundaries.** ASP.NET Core dependency injection wires controllers, feature services and the scoped EF Core context. Request and response DTOs keep public contracts separate from database entities, and the API validates writes independently of Angular.
- **Ownership and security.** Identity handles password checks and lockout. Expiring JWTs protect API requests, transaction queries are scoped to the current user, and catalog writes require the Admin role. Login and registration have rate limits. Production uses restricted CORS, enforcing CSP and security headers.
- **Financial and date semantics.** The Backend owns EUR allocation, quantities and decimal projections, and returns exact presentation values. The client preserves user-selected calendar days while technical timestamps remain UTC.
- **Bounded reads and client interaction.** Transactions uses cursor pagination. Alternatives and Investments each load their data once. Filtering and sorting Alternatives or changing an investment horizon requires no extra API request. The expanded Alternatives catalog left the initial Angular bundle unchanged in the verified v1.3 build.
- **Release operations.** Existing Admin endpoints supported the catalog expansion without a schema change. Read-only inventory and a private, interruption-safe journal supported verification, resumption and targeted rollback. [Engineering review](docs/v1.3-alternatives-engineering.md)

## Testing and quality

| v1.9 verification | Result |
| --- | --- |
| Hosted regression suites | **233/233 Backend** and **480/480 Angular**, **713** total |
| Timezone coverage | **235/235** expanded local and **80/80** hosted per zone |
| Dependency audits | **0 findings** in the verified full and production Bun and transitive NuGet audits |
| Public Angular artifacts | **40/40** exact path and SHA-256 matches |
| Owner-confirmed production acceptance | **10/10** Revision A and **16/16** Revision B, including physical iPhone, VoiceOver and OS-level reduced motion within the agreed checklist |

[Hosted CI](https://github.com/LMilenov/BetAware/actions/runs/51020295003) · [v1.9 release record](docs/v1.9-release.md)

| v1.8 verification | Result |
| --- | --- |
| Local regression suites | **232/232 Backend** and **462/462 Angular** |
| Local timezone coverage | **462/462** in each of UTC, Europe/Sofia, America/New_York and Asia/Tokyo |
| Hosted CI and Bun audits | Both jobs passed, with **0 findings** in the full and production audits |
| Public Angular artifacts | **35/37** exact SHA-256 matches and **37/37** content matches after normalizing generated font URLs and the stylesheet filename |
| Owner-confirmed acceptance | **15/15 local** and **9/9 main production checks**. The production physical iPhone and VoiceOver checks also passed within the agreed checklist. |

[Hosted CI](https://github.com/LMilenov/BetAware/actions/runs/50262091453) · [v1.8 release record](docs/v1.8-release.md)

<details>
<summary>Historical v1.7 verification</summary>

| v1.7 evidence for accepted production Revision B | Result |
| --- | ---: |
| Backend and Angular regression suites | **232/232** and **460/460**, **692** unique repository tests |
| Expanded local timezone coverage | **357/357** in each of UTC, Europe/Sofia, America/New_York and Asia/Tokyo |
| Hosted CI and Bun audits | Both jobs passed, with **0 findings** in the full and production audits |
| Public Angular artifacts | **37/37** exact path and SHA-256 matches |
| Owner-confirmed production acceptance | **25/25** across Revisions A and B |

The physical iPhone and VoiceOver waiver for v1.7 remains in effect. [Hosted CI](https://github.com/LMilenov/BetAware/actions/runs/50000683623) · [Verification and limitations](docs/v1.7-release.md)

</details>

<details>
<summary>Historical v1.6 verification</summary>

| v1.6 evidence for the accepted production revision | Result |
| --- | ---: |
| Hosted Backend and Angular test suites | **174/174** and **300/300**, **474/474** combined |
| Timezone suites | **78/78** hosted and **214/214** expanded locally per zone |
| Full and production Bun audits | **0 findings** in each accepted hosted audit |
| Public Angular artifacts | **31/31** matched by SHA-256 |
| Owner-confirmed acceptance | **63/63** local, **20/20** production, **83/83** cumulative |

The two timezone suites cover UTC, Europe/Sofia, America/New_York and Asia/Tokyo. Production acceptance includes 10/10 desktop and 10/10 physical iPhone Chrome checks. [Hosted CI](https://github.com/LMilenov/BetAware/actions/runs/49094318417) · [Production evidence](docs/v1.6-production-deployment.md)

</details>

<details>
<summary>Historical v1.3 verification</summary>

| v1.3 evidence | Result |
| --- | ---: |
| Backend and Angular automated tests | **242/242** (115 Backend, 127 Angular) |
| Timezone-sensitive test executions | **176/176** (the same 44 tests in each of four timezones) |
| Alternatives responsive checks and independent financial reference budgets | **18/18** and **11** |
| Production catalog verification | **24/24** |
| Owner-confirmed production acceptance | **38/39**, zero failures, including **8/8** on physical iPhone Chrome |
| Public build integrity | **6/6 HTML routes** and **15/15 JS/CSS assets** matched by SHA-256 |

Production builds, local end-to-end testing and both exact-release CI jobs passed. Timezone executions, responsive checks and acceptance results are tracked separately from the 242 automated tests. [Engineering evidence](docs/v1.3-alternatives-engineering.md) · [Production acceptance](docs/v1.3-alternatives-release.md#final-production-acceptance)

</details>

## Local development

Use the **.NET 10 SDK**, **Node.js 24.24.0**, **Bun 1.4.5** and **PostgreSQL 17**. The [local development guide](docs/local-development.md) covers local secrets, existing EF migrations, optional synthetic catalogs, full test commands, production builds and Docker.

Once configured for a dedicated local database:

```bash
dotnet restore BetAware.sln
ASPNETCORE_ENVIRONMENT=Development dotnet ef database update --project API
dotnet run --project API --launch-profile http
```

In a second terminal:

```bash
cd client
bash scripts/build-frontend.sh prepare
bun run start
```

The client opens on [localhost:4200](http://localhost:4200). The API launch profile listens on [localhost:5194](http://localhost:5194). The preparation script installs from the frozen Bun lockfile, skips dependency lifecycle scripts and runs the full and production audits.

From the repository root, use a separate disposable loopback PostgreSQL instance for Backend tests. Set its actual port in the first command:

```bash
BETAWARE_TEST_POSTGRES_PORT=55432 dotnet test API.Tests/API.Tests.csproj
dotnet build BetAware.sln --configuration Release

cd client
bash scripts/build-frontend.sh prepare
bun run test --watch=false
bun run build --configuration production
```

The Angular production build is written to `client/dist/client/browser`.

## Deployment and release history

GitHub Actions builds and tests the Backend with isolated PostgreSQL and builds and tests Angular. Render serves the static client and Dockerized API with **After CI Checks Pass**. The release runbook records the manual frontend fallback, production verification and rollback. [CI workflow](.github/workflows/ci.yml) · [Production runbook](docs/production-runbook.md)

| Published release | Focus |
| --- | --- |
| [v1.0.0 — Engineering Foundation](https://github.com/LMilenov/BetAware/releases/tag/v1.0.0) | Core product, security hardening, tests, performance work and CI/CD. |
| [v1.1.0 — Investment Expansion](https://github.com/LMilenov/BetAware/releases/tag/v1.1.0) | Eight scenarios and independent investment horizons. |
| [v1.2.0 — Mobile Experience](https://github.com/LMilenov/BetAware/releases/tag/v1.2.0) | Mobile navigation, responsive cards and native date controls. |
| [v1.3.0 — Alternatives Expansion](https://github.com/LMilenov/BetAware/releases/tag/v1.3.0) | Expanded catalog, client-side search, filters and sorting. |
| [v1.4.0 — Account Management & Security](https://github.com/LMilenov/BetAware/releases/tag/v1.4.0) | Account management, transactional email and encrypted key persistence. |
| [v1.5.0 — Advanced Analytics](https://github.com/LMilenov/BetAware/releases/tag/v1.5.0) | Analytics reports, charts, exact data tables and deterministic Smart Insights. |
| [v1.6.0 — Interactive Demo & Navigation Improvements](https://github.com/LMilenov/BetAware/releases/tag/v1.6.0) | Local fictional workspace and responsive navigation improvements. |

The [v1.7.0 GitHub Release](https://github.com/LMilenov/BetAware/releases/tag/v1.7.0) is published. [v1.8.0](https://github.com/LMilenov/BetAware/releases/tag/v1.8.0) remains the latest published stable release. The v1.9 Smart Insights deployment is live and owner-accepted. Its official tag and GitHub Release await separate authorization. [v1.9 release record](docs/v1.9-release.md)

## Known limitations

- Multi-page Transactions pagination passed locally and remains unverified in production. Device and accessibility verification is limited to the documented test scope.
- Demo edits are scoped to browser-session storage. Memory-only operation can lose edits on refresh and blocked writes preserve the earlier accepted snapshot.
- Browser tokens use localStorage, so script execution on the frontend origin is a security boundary. Production proxy partitioning remains an open verification item.
- Very large transaction histories can be sensitive to the database query plan. The single-year Analytics chart can leave extra horizontal space. The deployment can experience cold starts. Angular Auto-Deploy has required a manual fallback on some releases. [Operational limitations](docs/production-runbook.md) · [Release evidence](docs/v1.3-alternatives-release.md#final-production-acceptance)

## Documentation

- [v1.9 release record and proposed release notes](docs/v1.9-release.md) · [Smart Insights engineering and verification](docs/v1.9-smart-insights.md)

- [v1.8 release record and proposed release notes](docs/v1.8-release.md) · [Visual refresh engineering and verification](docs/v1.8-visual-refresh.md)

- [v1.7 release record and proposed release notes](docs/v1.7-release.md) · [Production deployment](docs/v1.7-production-deployment.md) · [Testing and security review](docs/v1.7-testing-security-review.md)
- [v1.6 release documentation](docs/v1.6-release.md) · [Production acceptance](docs/v1.6-production-deployment.md) · [Demo architecture](docs/v1.6-demo-session-engine.md)
- [v1.5 release record](docs/v1.5-analytics-release.md) · [Analytics API](docs/v1.5-analytics-backend.md) · [Angular Analytics](docs/v1.5-analytics-frontend.md)
- [Local development and tests](docs/local-development.md) · [Screenshot gallery](docs/screenshots.md) · [Architecture](docs/architecture.md)
- [v1.3 engineering review](docs/v1.3-alternatives-engineering.md) · [Alternatives catalog](docs/v1.3-alternatives-catalog.md) · [v1.3 release record](docs/v1.3-alternatives-release.md)
- [Investment engineering](docs/v1.1-investment-engineering.md) · [Mobile verification matrix](docs/v1.2-mobile-test-matrix.md) · [Performance engineering](docs/stage-5-engineering.md)
- [Production runbook](docs/production-runbook.md) · [Stage 6 release record](docs/stage-6-release.md) · [Project context and roadmap](PROJECT_CONTEXT.md)

## Author

[L. Milenov (@LMilenov)](https://github.com/LMilenov) · Full-stack portfolio project
