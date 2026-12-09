# Run BetAware locally

## Requirements

- .NET 10 SDK and the compatible EF Core CLI. CI verifies with `dotnet-ef` 10.0.8.
- Node.js 24.23.0 and Bun 1.4.5, as pinned in `client/package.json`. Obtain Bun from the [official release](https://github.com/oven-sh/bun/releases/tag/bun-v1.4.5) and verify the checksum for the selected platform and archive.
- PostgreSQL 17 with a dedicated local development database and a role that can apply its schema.
- Docker is optional for running the API container.

## Configure and start

Create a local database, for example `betaware_dev`. Set the following as environment variables for the API, or use .NET User Secrets on the `API` project with the corresponding colon-separated keys. These examples use placeholders. Keep actual local credentials and signing material outside Git.

| Environment variable | Development value |
| --- | --- |
| `ConnectionStrings__DefaultConnection` | `Host=127.0.0.1;Port=5432;Database=betaware_dev;Username=<local-role>;Password=<local-password>` |
| `Jwt__Key` | Unique randomly generated signing material of at least 64 UTF-8 bytes |
| `Jwt__Issuer` | `betaware-local` |
| `Jwt__Audience` | `betaware-client-local` |
| `Jwt__LifetimeMinutes` | Optional, defaults to 60. Supported range is 1–1440. |
| `Cors__AllowedOrigins__0` | `http://localhost:4200` |
| `Admin__BootstrapEnabled` | Optional, defaults to false. |

If the EF tool is missing, install the version used in CI:

```bash
dotnet tool install --global dotnet-ef --version 10.0.8
```

From the repository root, against the dedicated local database:

```bash
dotnet restore BetAware.sln
ASPNETCORE_ENVIRONMENT=Development dotnet ef database update --project API
dotnet run --project API --launch-profile http
```

The migration command applies the existing schema locally. Schema migrations are separate from API startup. In a separate terminal:

```bash
cd client
bash scripts/build-frontend.sh prepare
bun run start
```

Open [the Angular client](http://localhost:4200). It calls the local API at [localhost:5194](http://localhost:5194). Register a local user and add synthetic transactions to exercise Dashboard, Transactions, Alternatives and Investments.

### Optional local catalog fixtures

The API can initialize its base investment scenarios during startup. Set `InvestmentCatalog__SeedExpansion=true` in Development to add the approved expansion to a disposable database.

Alternatives starts empty on a fresh database. To load the 24 approved examples, use a fresh disposable local database with the existing Admin bootstrap configuration set to local synthetic values and follow the [local catalog setup](v1.3-alternatives-release.md#local-catalog-setup). Keep bootstrap disabled for normal startup.

## Tests and builds

For the full Backend suite, start a separate disposable PostgreSQL 17 instance bound to loopback. Its `postgres` user is accessible without credentials only from loopback. The Backend integration and existing migration tests create their own databases. Use the temporary instance's port for `BETAWARE_TEST_POSTGRES_PORT`.

```bash
BETAWARE_TEST_POSTGRES_PORT=55432 dotnet test API.Tests/API.Tests.csproj
dotnet build BetAware.sln --configuration Release

cd client
bash scripts/build-frontend.sh prepare
bun run test --watch=false
bun run build --configuration production
```

Use the actual disposable PostgreSQL port in place of the example 55432 before running the Backend tests. The built Angular site is in `client/dist/client/browser`. See [CI](../.github/workflows/ci.yml) for the full automation and timezone test loop.

## Docker API

From the repository root:

```bash
docker build -t betaware-api .
docker run --rm --env-file /tmp/betaware-local.env \
  -p 127.0.0.1:10000:10000 betaware-api
```

Create the private local env file with the same API configuration and a PostgreSQL host reachable inside the container. With Docker Desktop and a host database, use `host.docker.internal`. Apply existing migrations locally before starting the container. The image runs as an unprivileged user and uses `PORT` or defaults to 10000.

```bash
curl -fsS http://127.0.0.1:10000/health/live
curl -fsS http://127.0.0.1:10000/health/ready
```

To use the existing Angular development environment with the container, set `PORT=5194` and map host port 5194 to container port 5194. The CORS origin remains `http://localhost:4200`.

## v1.4 account links and email pickup

Use a dedicated local PostgreSQL database and apply the existing migrations, including `20261207102058_PersistAccountProtectionKeys`. Delivery defaults to Disabled. For accounts with synthetic addresses only, set `AccountEmail__Mode=Pickup`, `AccountEmail__FrontendOrigin=http://localhost:4200`, and `AccountEmail__PickupDirectory` to an absolute private directory outside the repository. Create it with owner-only permissions. Open the link in the relevant JSON pickup file locally. These files contain sensitive action URLs and must stay outside Git, external logs and support tickets. Use real local Identity users. CI substitutes only the mail transport.

For a restart rehearsal, also set `AccountEmail__KeyStorage=Postgres`, `AccountEmail__KeyCertificatePath` and `AccountEmail__KeyCertificatePassword` for a disposable RSA PKCS#12 certificate. Keep the temporary private key and password outside Git. Keep the same database and certificate across the restart. Ephemeral storage is the pickup default and drops outstanding tokens on restart. See the [verification matrix](v1.4-account-management-test-matrix.md).
