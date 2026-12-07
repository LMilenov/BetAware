# BetAware architecture

```mermaid
flowchart LR
    Browser["Browser / Angular 21"]
    Static["Render static site"]
    API["Render web service / ASP.NET Core 10"]
    DB["Neon / PostgreSQL"]
    CI["GitHub Actions"]
    TestDb["Disposable PostgreSQL"]
    Static -->|Serves Angular assets| Browser
    Browser -->|HTTPS JSON and bearer| API
    API -->|EF Core / Npgsql| DB
    CI -->|Uses isolated test databases| TestDb
```

## Request and auth flow

1. Angular submits login to the account controller. Its request opts out of authenticated session handling.
2. Identity checks the password and account lockout. The token service issues a signed, expiring JWT with the user identifier and assigned roles.
3. Angular restores usable tokens, handles local expiration and synchronizes session changes across tabs. Its interceptor attaches a token only for the configured API origin and path. A 401 ends only the current authenticated session.
4. The API validates JWTs and role authorization independently of client guards. Transaction queries constrain IDs and cursor positions to the authenticated user. Response headers prevent caching API controller data.
5. The startup pipeline applies explicitly trusted forwarding before route-based controls, CORS before authentication rate limiting, and authentication before authorization. Structured diagnostics use constant route templates, status and trace IDs.

The API uses one scoped EF Core context per normal request. Reporting, investment and Alternatives services are scoped; shared time is provided by a singleton TimeProvider. Projection reads operate on user-scoped data. The readiness check owns a short-lived PostgreSQL connection. Existing schema migrations are applied separately from process startup.

## Business boundaries

- Calendar dates represent a user-selected date. Created and updated timestamps remain UTC. Legacy UTC noon inputs remain compatible.
- Monetary calculations are EUR-only. Cursor pagination preserves the legacy list endpoint and avoids using a cursor as an authorization credential.
- Dashboard uses a common filtered transaction scope. Investment allocation uses the minimum and optional increment before decimal annual compounding.
- Alternatives compares recorded positive losses with active, compatible catalog prices and exposes exact display values. Admin rights govern catalog writes.
- Identity bootstrap is disabled by default. When approved and enabled it may create only the first administrator. Default investment startup data is provisioned in a serialized transaction independent of catalog data.

Render terminates HTTPS. The API container listens on the Render port. The static host and API have different origins. LocalStorage is the current client persistence mechanism, so client-side script execution remains a security boundary. [Production runbook](production-runbook.md)

## v1.1 investment horizons

The deployed v1.1 release adds `GET /api/investments/horizons`. One authenticated-user PostgreSQL aggregate and one active catalog read provide the inputs for the existing decimal calculator. Every scenario shares the same budget snapshot. The response includes 1-, 5-, 10-, 25- and 50-year projections and exact EUR presentation values. The Angular route keeps selection by stable scenario ID and chooses among server values locally. The Dashboard and existing Investments endpoints retain their contracts. [Engineering design and measurements](v1.1-investment-engineering.md)

## v1.2 mobile presentation

The deployed mobile client renders one guarded Angular shell. A shared navigation definition drives the desktop rail and the native modal drawer. The drawer uses the browser top layer and CSS scroll locking keyed to the open dialog. Transactions uses the same service, filtered page, cursor and action handlers for both its semantic desktop table and CSS-selected mobile cards. Layout and viewport changes need no API calls. [Mobile engineering](v1.2-mobile-engineering.md)

The Transactions and Dashboard date forms share responsive CSS. Below 768 CSS px the native date controls stack and keep a 16 px input font and 44 px minimum target. Desktop and tablet keep the side-by-side arrangement. On tablet the Dashboard chart may scroll inside its own container. The date contract, filtering, pagination and financial calculations retain their existing semantics. [Production acceptance](v1.2-mobile-release.md#final-production-acceptance)

## v1.3 Alternatives

The deployed v1.3 client reads the existing authenticated Alternatives catalog and derives visible cards with Angular signals. It uses the returned quantity for affordability, the API numeric price for stable sort and the exact presentation strings for EUR output. Search, category, sorting, affordability and reset act on the loaded response. SVGs are local presentation selected by name or category. The Backend still owns independent financial comparisons and accepts the expanded text categories without an EF schema change. [Engineering](v1.3-alternatives-engineering.md)

The deployed catalog contains 24 active EUR records in eight categories. The owner verified that opening Alternatives makes one catalog GET and that search, filters, sorting, reset and resize make zero additional requests. The expansion used existing Admin API writes with a private interruption-safe journal. [Production release](v1.3-alternatives-release.md#final-production-acceptance)

## v1.4 account management candidate

`AccountManagementController` resolves the current user from the JWT, keeps email read-only and exposes the public recovery and verification actions. JWT bearer validation compares the signed session stamp digest with the user's current Identity stamp. Angular owns only browser session state and routes public link operations without a bearer token. A bounded worker generates purpose-specific Identity links and writes local pickup messages or calls the configured transactional HTTPS transport. The Data Protection key ring can persist in PostgreSQL with certificate encryption. See [account engineering](v1.4-account-management-engineering.md) and [account security](v1.4-account-management-security.md).
