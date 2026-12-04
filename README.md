# BetAware

BetAware helps people see the financial impact of their recorded gambling activity. It combines a private wins-and-losses ledger with a period-based dashboard and illustrative comparisons for spending, saving and investing.

[Open BetAware](https://betaware-client.onrender.com)

## What it does

- **Transactions** — record, edit and delete wins and losses. Filter by category and inclusive calendar dates, and navigate 20, 50 or 100 rows at a time with cursor pagination. The original list endpoint remains available.
- **Dashboard** — review wins, losses, net result, win rate, monthly activity and category breakdowns using the same filtered records. Choose a 3-, 6-, 12- or 24-month preset or a custom range of up to 24 inclusive calendar months.
- **Alternatives** — compare recorded losses with an API-driven EUR catalog. Cards show realistic quantities for the illustrative prices. Administrators maintain catalog entries through authenticated API endpoints.
- **Investments** — compare independent, educational scenarios using an entry minimum, optional investment increment and annual compounding. The Dashboard uses the selected period. The Investments page uses the all-time budget.

## Architecture and stack

Angular 21, TypeScript and RxJS power the client. The API uses ASP.NET Core and .NET 10, ASP.NET Core Identity, EF Core and Npgsql. PostgreSQL stores the data. A Render static site serves Angular, a separate Render web service runs the Dockerized API, and Neon hosts PostgreSQL. [Architecture](docs/architecture.md)

Login issues an expiring HS512 JWT. The API validates the signature, issuer, audience and lifetime, enforces ownership of financial data, and requires the Admin role for catalog writes. The client handles local expiry, cross-tab session changes and current-session HTTP 401 responses. Login and registration have separate rate limits and Identity tracks account lockout.

## Run locally

Use the .NET 10 SDK, Node.js 24 and npm, PostgreSQL 17, and the .NET 10 EF CLI. Create a dedicated local database such as `betaware_dev`. Set local development values through .NET User Secrets or environment variables.

| Environment variable | Development value |
|---|---|
| `ConnectionStrings__DefaultConnection` | `Host=127.0.0.1;Database=betaware_dev;Username=<local-user>;Password=<local-password>` |
| `Jwt__Key` | Unique random signing material of at least 64 UTF-8 bytes |
| `Jwt__Issuer` | `betaware-local` |
| `Jwt__Audience` | `betaware-client-local` |
| `Jwt__LifetimeMinutes` | Optional. Defaults to 60. Supported range 1–1440. |
| `Cors__AllowedOrigins__0` | `http://localhost:4200` |
| `Admin__BootstrapEnabled` | Optional. Defaults to false. |

With those values configured, from the repository root:

```bash
dotnet restore BetAware.sln
dotnet tool install --global dotnet-ef --version 10.0.8 # if not already installed
dotnet ef database update --project API
dotnet run --project API --launch-profile http
```

Open another terminal:

```bash
cd client
npm ci
npm start
```

The client opens at [localhost:4200](http://localhost:4200) and calls the API at [localhost:5194](http://localhost:5194). The database update command is for the local database selected above. The API does not apply schema migrations at startup. Startup can create missing investment defaults. The Alternatives catalog is empty on a fresh database until an administrator creates entries.

### Docker

Build from the repository root with `docker build -t betaware-api .`. Store the same local-only values in an ignored file such as `/tmp/betaware-local.env`. On Docker Desktop, use `host.docker.internal` for a developer PostgreSQL instance reachable from Docker, or put the API and a disposable PostgreSQL container on the same network.

```bash
docker run --rm --env-file /tmp/betaware-local.env \
  -p 127.0.0.1:10000:10000 betaware-api
```

From a second terminal:

```bash
curl -fsS http://127.0.0.1:10000/health/live
curl -fsS http://127.0.0.1:10000/health/ready
```

The image uses the provided `PORT` or defaults to 10000 and runs as an unprivileged user. To use the local Angular client with a Docker API, set `PORT=5194` and map host port 5194 to container port 5194.

## Tests and delivery

```bash
dotnet test API.Tests/API.Tests.csproj
cd client
npm test -- --watch=false
npm run build -- --configuration production
```

For the full backend suite, start a disposable local PostgreSQL 17 server with a `postgres` user accessible without credentials only from loopback, and set `BETAWARE_TEST_POSTGRES_PORT` to its port. The relevant tests create their own databases and exercise existing migrations. Never set the variable to the port of a shared or production server.

The six-stage engineering roadmap is complete within its documented scope. Stage 6 is the historical production baseline and remains an application rollback reference. [Stage 6 completion record](docs/stage-6-release.md#production-completion-record)

## BetAware v1.1 — Investment Expansion

At v1.1 release completion, both Render services were Live at `b23ddaebcfb73fb8230469d28fbb9ffce2d0b624`. The owner confirmed 28/28 production smoke checks, and public verification matched all 15 JS/CSS assets and enforcing CSP. Investments provides eight independent scenarios with selectable 1-, 5-, 10-, 25- and 50-year horizons. The API calculates and presents exact EUR amounts. In Development, `InvestmentCatalog__SeedExpansion=true` initializes the eight approved examples in a disposable database.

Both services retain **After CI Checks Pass**. Angular needed manual deployment for the second time. Diagnosis remains an open operational task. [Release record](docs/v1.1-investment-release.md#production-verification-and-completion) · [Engineering](docs/v1.1-investment-engineering.md) · [Assumptions](docs/v1.1-investment-assumptions.md)

## BetAware v1.2 — Mobile Experience

The v1.2 production closeout verified corrective Angular release `f07444d5bdb9f5c7b94e3370d68f21fb22092b76`. v1.2 adds a compact mobile header, navigation drawer, transaction cards and responsive financial views and forms. The owner accepted the design in Chrome on a physical iPhone. Final production acceptance was 26/27 with zero reported failures. Multi-page Transactions pagination passed locally and remains unverified in production. [Verification matrix](docs/v1.2-mobile-test-matrix.md) · [Production acceptance and rollback](docs/v1.2-mobile-release.md#final-production-acceptance)

## BetAware v1.3 — Alternatives Expansion

Production Angular is Live at `983062a6471b5b4c0adf0872ab254192323c5f1c`. The API-driven catalog includes 24 alternatives in eight categories, with name search, category and affordability filters, and price sorting. The six original records were preserved. Prices are illustrative estimates. The owner accepted the release on physical iPhone Chrome and confirmed 38/39 production checks, with zero failures and only multi-page Transactions pagination unverified in production. [Catalog](docs/v1.3-alternatives-catalog.md) · [Acceptance and rollback](docs/v1.3-alternatives-release.md#final-production-acceptance)

## Security and known limitations

Bearer tokens are stored in browser localStorage and remain accessible to JavaScript on the frontend origin. Administrator bootstrap is opt-in. The API accepts forwarded client IPs only from explicitly trusted proxies or networks. Provider ingress and the resulting production rate-limit partitioning require controlled verification. There is no permanent pagination index added by Stage 5 or 6. The current deployment may experience free-tier cold starts.

BetAware is a portfolio and awareness tool. Alternative prices and investment projections are illustrative. This application does not provide betting recommendations, guarantee returns, or give investment advice.
