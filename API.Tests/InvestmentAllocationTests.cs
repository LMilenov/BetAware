using System.Net.Http.Headers;
using System.Net.Http.Json;
using API.Data;
using API.DTOs.Dashboard;
using API.DTOs.Investments;
using API.Entities;
using API.Entities.Investments;
using API.Enums;
using API.Services;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace API.Tests;

public class InvestmentAllocationTests
{
    private const string PreviousMigration = "20260913143350_AddInvestmentScenarios";
    private const string PostgresPort = "BETAWARE_TEST_POSTGRES_PORT";

    [PostgresFact]
    public async Task ExistingDatabaseBackfillsDefaultsPreservesOtherRowsAndSupportsRollback()
    {
        await using var services = CreateServices(NewConnection());
        await using var scope = services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var migrator = database.GetService<IMigrator>();
        await migrator.MigrateAsync(PreviousMigration);
        await database.Database.ExecuteSqlRawAsync("""
            INSERT INTO "InvestmentScenarios"
                ("Name", "Description", "MinimumAmount", "AnnualReturnRate", "Currency", "IsActive")
            VALUES
                ('Emergency Savings', 'Existing savings', 10, 0, 'EUR', TRUE),
                ('Savings Account', 'Existing savings account', 50, 1.5, 'EUR', TRUE),
                ('Government Bonds', 'Existing custom assumptions', 120, 2.75, 'EUR', TRUE),
                ('Global ETF', 'Existing ETF', 25, 6, 'EUR', TRUE),
                ('Government Bonds', 'Other currency', 80, 3, 'USD', FALSE),
                ('Custom scenario', 'Unrelated', 17.1234, 4.125, 'EUR', FALSE)
            """);

        await migrator.MigrateAsync();
        Assert.False(database.Database.HasPendingModelChanges());
        var scenarios = await database.InvestmentScenarios.AsNoTracking().ToListAsync();
        Assert.Equal(6, scenarios.Count);
        var bonds = Assert.Single(scenarios, row => row.Name == "Government Bonds" && row.Currency == "EUR");
        Assert.Equal((120m, 2.75m, (decimal?)100m), (bonds.MinimumAmount, bonds.AnnualReturnRate, bonds.InvestmentIncrement));
        var etf = Assert.Single(scenarios, row => row.Name == "Global ETF");
        Assert.Equal(25m, etf.InvestmentIncrement);
        Assert.All(scenarios.Except([bonds, etf]), row => Assert.Null(row.InvestmentIncrement));
        var unrelated = Assert.Single(scenarios, row => row.Name == "Custom scenario");
        Assert.Equal((17.1234m, 4.125m, false), (unrelated.MinimumAmount, unrelated.AnnualReturnRate, unrelated.IsActive));

        await InvestmentScenarioSeeder.SeedAsync(scope.ServiceProvider);
        Assert.Equal(6, await database.InvestmentScenarios.CountAsync());
        Assert.Equal(120m, (await database.InvestmentScenarios.FindAsync(bonds.Id))!.MinimumAmount);

        await migrator.MigrateAsync(PreviousMigration);
        var columnExists = await database.Database.SqlQueryRaw<bool>("""
            SELECT EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND table_name = 'InvestmentScenarios'
                  AND column_name = 'InvestmentIncrement'
            ) AS "Value"
            """).SingleAsync();
        Assert.False(columnExists);
        Assert.Equal(6, await database.Database.SqlQueryRaw<int>("""
            SELECT count(*)::int AS "Value" FROM "InvestmentScenarios"
            """).SingleAsync());

        await migrator.MigrateAsync();
        var restored = await database.InvestmentScenarios.AsNoTracking().SingleAsync(row => row.Id == bonds.Id);
        Assert.Equal((120m, 2.75m, (decimal?)100m), (restored.MinimumAmount, restored.AnnualReturnRate, restored.InvestmentIncrement));
    }

    [PostgresFact]
    public async Task FreshDatabaseSeedsApprovedDefaultsIdempotently()
    {
        await using var services = CreateServices(NewConnection());
        await using var scope = services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await database.Database.MigrateAsync();
        Assert.Empty(await database.InvestmentScenarios.ToListAsync());

        await InvestmentScenarioSeeder.SeedAsync(scope.ServiceProvider);
        var firstIds = await database.InvestmentScenarios.OrderBy(row => row.Id).Select(row => row.Id).ToListAsync();
        await InvestmentScenarioSeeder.SeedAsync(scope.ServiceProvider);
        var scenarios = await database.InvestmentScenarios.OrderBy(row => row.Id).ToListAsync();

        Assert.Equal(firstIds, scenarios.Select(row => row.Id));
        Assert.Collection(scenarios,
            row => AssertScenario(row, "Emergency Savings", 10m, null, 0m),
            row => AssertScenario(row, "Savings Account", 50m, null, 1.5m),
            row => AssertScenario(row, "Government Bonds", 100m, 100m, 2.5m),
            row => AssertScenario(row, "Global ETF", 25m, 25m, 6m));
    }

    [PostgresFact]
    public async Task AllocationMatchesApprovedBudgetMatrixAndCentBoundaries()
    {
        await using var services = CreateServices(NewConnection());
        await using var scope = services.CreateAsyncScope();
        var database = await MigrateAndSeedAsync(scope.ServiceProvider);
        var user = new AppUser { UserName = "allocation-user" };
        var other = new AppUser { UserName = "other-user" };
        var loss = Transaction(user, 0m, TransactionType.Loss);
        database.AddRange(loss, Transaction(user, 500m, TransactionType.Win), Transaction(other, 1000m, TransactionType.Loss));
        database.InvestmentScenarios.Add(new InvestmentScenario { Name = "Inactive", IsActive = false });
        await database.SaveChangesAsync();

        var service = new InvestmentsService(database);
        (decimal Budget, decimal[] Allocated)[] matrix =
        [
            (0m, [0m, 0m, 0m, 0m]),
            (5m, [0m, 0m, 0m, 0m]),
            (10m, [10m, 0m, 0m, 0m]),
            (25m, [25m, 0m, 0m, 25m]),
            (37m, [37m, 0m, 0m, 25m]),
            (50m, [50m, 50m, 0m, 50m]),
            (100m, [100m, 100m, 100m, 100m]),
            (123.45m, [123.45m, 123.45m, 100m, 100m])
        ];
        string[] names = ["Emergency Savings", "Savings Account", "Government Bonds", "Global ETF"];
        decimal[] minimums = [10m, 50m, 100m, 25m];
        decimal?[] increments = [null, null, 100m, 25m];
        foreach (var (budget, allocated) in matrix)
        {
            loss.Amount = budget;
            await database.SaveChangesAsync();
            var results = await service.GetInvestmentPotentialAsync(user.Id, 1);
            Assert.Equal(4, results.Count);
            for (var index = 0; index < names.Length; index++)
            {
                var result = Assert.Single(results, item => item.InvestmentName == names[index]);
                AssertAllocation(result, budget, allocated[index], minimums[index], increments[index]);
                if (allocated[index] == 0 || index == 0)
                {
                    Assert.Equal(0m, result.EstimatedProfit);
                }
            }
        }

        for (var index = 0; index < minimums.Length; index++)
        {
            var minimum = minimums[index];
            var increment = increments[index];
            foreach (var offset in new[] { -0.01m, 0m, 0.01m })
            {
                loss.Amount = minimum + offset;
                await database.SaveChangesAsync();
                var results = await service.GetInvestmentPotentialAsync(user.Id, 1);
                var result = Assert.Single(results, item => item.InvestmentName == names[index]);
                var expected = offset < 0 ? 0m : increment ?? loss.Amount;
                AssertAllocation(result, loss.Amount, expected, minimum, increment);
            }
        }
    }

    [PostgresFact]
    public async Task InvalidActiveThresholdOrIncrementFailsBeforeAllocation()
    {
        await using var services = CreateServices(NewConnection());
        await using var scope = services.CreateAsyncScope();
        var database = await MigrateAndSeedAsync(scope.ServiceProvider);
        var scenario = await database.InvestmentScenarios.SingleAsync(row => row.Name == "Emergency Savings");
        var service = new InvestmentsService(database);

        (decimal Minimum, decimal? Increment)[] invalidCases = [(0m, null), (-1m, null), (10m, 0m), (10m, -1m)];
        foreach (var (minimum, increment) in invalidCases)
        {
            scenario.MinimumAmount = minimum;
            scenario.InvestmentIncrement = increment;
            await database.SaveChangesAsync();
            await Assert.ThrowsAsync<InvalidOperationException>(() => service.GetInvestmentPotentialAsync("unused", 1));
        }
    }

    [PostgresFact]
    public async Task DashboardAndInvestmentsEndpointsReturnTheSameAllocations()
    {
        var connection = NewConnection();
        await using var app = await AccountLockoutTests.StartAsync(builder =>
            builder.Configuration["ConnectionStrings:DefaultConnection"] = connection);
        var user = await AccountLockoutTests.CreateUserAsync(app, "investments@example.test");
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var database = await MigrateAndSeedAsync(scope.ServiceProvider);
            database.GamblingTransactions.Add(Transaction(user, 123.45m, TransactionType.Loss));
            await database.SaveChangesAsync();
        }

        using var client = app.GetTestClient();
        using var login = await client.PostAsJsonAsync("/api/account/login",
            new { email = user.Email, password = AccountLockoutTests.Password });
        login.EnsureSuccessStatusCode();
        var body = await login.Content.ReadFromJsonAsync<Dictionary<string, string>>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", body!["token"]);
        var dashboard = await client.GetFromJsonAsync<DashboardDto>("/api/dashboard?years=3");
        var investments = await client.GetFromJsonAsync<List<InvestmentPotentialDto>>("/api/investments/potential?years=3");

        Assert.NotNull(dashboard);
        Assert.NotNull(investments);
        Assert.Equal(4, investments.Count);
        foreach (var investment in investments)
        {
            var match = Assert.Single(dashboard.InvestmentPotential, item => item.InvestmentScenarioId == investment.InvestmentScenarioId);
            Assert.Equivalent(investment, match);
        }

        var catalog = await client.GetFromJsonAsync<List<InvestmentScenarioDto>>("/api/investments");
        Assert.NotNull(catalog);
        var bonds = Assert.Single(catalog, item => item.Name == "Government Bonds");
        var detail = await client.GetFromJsonAsync<InvestmentScenarioDto>($"/api/investments/{bonds.Id}");
        Assert.NotNull(detail);
        Assert.Equal(100m, detail.InvestmentIncrement);
    }

    private static void AssertAllocation(InvestmentPotentialDto result, decimal budget, decimal allocated,
        decimal minimum, decimal? increment)
    {
        Assert.Equal(budget, result.InvestableAmount);
        Assert.Equal(minimum, result.MinimumAmount);
        Assert.Equal(increment, result.InvestmentIncrement);
        Assert.Equal(allocated, result.InvestedAmount);
        Assert.Equal(budget - allocated, result.UninvestedAmount);
        Assert.Equal(budget, result.InvestedAmount + result.UninvestedAmount);
        Assert.Equal(Math.Max(0m, minimum - budget), result.AmountRequiredToReachMinimum);
        Assert.Equal(increment is decimal step ? (int)(allocated / step) : 0, result.PossibleUnits);
    }

    private static void AssertScenario(InvestmentScenario scenario, string name, decimal minimum,
        decimal? increment, decimal rate)
    {
        Assert.Equal((name, minimum, increment, rate, "EUR", true),
            (scenario.Name, scenario.MinimumAmount, scenario.InvestmentIncrement, scenario.AnnualReturnRate,
                scenario.Currency, scenario.IsActive));
    }

    private static GamblingTransaction Transaction(AppUser user, decimal amount, TransactionType type) =>
        new() { User = user, Amount = amount, Type = type, TransactionDate = DateTime.UtcNow, CreatedAt = DateTime.UtcNow };

    private static async Task<AppDbContext> MigrateAndSeedAsync(IServiceProvider services)
    {
        var database = services.GetRequiredService<AppDbContext>();
        await database.Database.MigrateAsync();
        await InvestmentScenarioSeeder.SeedAsync(services);
        return database;
    }

    private static string NewConnection()
    {
        var port = ushort.Parse(Environment.GetEnvironmentVariable(PostgresPort)!);
        // Only a new database on the explicitly selected disposable loopback instance is migrated.
        return $"Host=127.0.0.1;Port={port};Database=betaware_allocation_{Guid.NewGuid():N};Username=postgres;SSL Mode=Disable;Pooling=false";
    }

    private static ServiceProvider CreateServices(string connection)
    {
        var services = new ServiceCollection();
        services.AddDbContext<AppDbContext>(options => options.UseNpgsql(connection));
        return services.BuildServiceProvider();
    }

    public sealed class PostgresFactAttribute : FactAttribute
    {
        public PostgresFactAttribute()
        {
            if (!ushort.TryParse(Environment.GetEnvironmentVariable(PostgresPort), out var port) || port == 0)
            {
                Skip = $"Set {PostgresPort} to the port of a disposable local PostgreSQL instance.";
            }
        }
    }
}
