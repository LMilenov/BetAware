using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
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
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace API.Tests;

public class InvestmentAllocationTests
{
    private const string PreviousMigration = "20260913143350_AddInvestmentScenarios";
    private const string PostgresPort = "BETAWARE_TEST_POSTGRES_PORT";
    private static readonly JsonSerializerOptions DashboardJson = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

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
    public async Task ConcurrentStartupSeedersCreateOneSetOfDefaults()
    {
        await using var services = CreateServices(NewConnection());
        await using var first = services.CreateAsyncScope();
        await using var second = services.CreateAsyncScope();
        var database = first.ServiceProvider.GetRequiredService<AppDbContext>();
        await database.Database.EnsureCreatedAsync();

        await Task.WhenAll(InvestmentScenarioSeeder.SeedAsync(first.ServiceProvider),
            InvestmentScenarioSeeder.SeedAsync(second.ServiceProvider));

        var rowCounts = await database.InvestmentScenarios
            .GroupBy(scenario => scenario.Name)
            .Select(group => group.Count())
            .ToListAsync();
        Assert.Equal(4, rowCounts.Count);
        Assert.All(rowCounts, count => Assert.Equal(1, count));
    }

    [PostgresFact]
    public async Task AllocationMatchesApprovedBudgetMatrixAndCentBoundaries()
    {
        await using var services = CreateServices(NewConnection());
        await using var scope = services.CreateAsyncScope();
        var database = await CreateSchemaAndSeedAsync(scope.ServiceProvider);
        var user = new AppUser { UserName = "allocation-user" };
        var other = new AppUser { UserName = "other-user" };
        var loss = Transaction(user, 0m, TransactionType.Loss);
        database.AddRange(loss, Transaction(user, 500m, TransactionType.Win), Transaction(other, 1000m, TransactionType.Loss));
        database.InvestmentScenarios.Add(new InvestmentScenario { Name = "Inactive", IsActive = false });
        await database.SaveChangesAsync();

        var service = new InvestmentsService(database, NullLogger<InvestmentsService>.Instance);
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
    public async Task InvalidActiveThresholdOrIncrementLeavesOtherProjectionsAvailable()
    {
        await using var services = CreateServices(NewConnection());
        await using var scope = services.CreateAsyncScope();
        var database = await CreateSchemaAndSeedAsync(scope.ServiceProvider);
        var scenario = await database.InvestmentScenarios.SingleAsync(row => row.Name == "Emergency Savings");
        var service = new InvestmentsService(database, NullLogger<InvestmentsService>.Instance);

        (decimal Minimum, decimal? Increment)[] invalidCases = [(0m, null), (-1m, null), (10m, 0m), (10m, -1m)];
        foreach (var (minimum, increment) in invalidCases)
        {
            scenario.MinimumAmount = minimum;
            scenario.InvestmentIncrement = increment;
            await database.SaveChangesAsync();
            var projections = await service.GetInvestmentPotentialAsync("unused", 1);
            var unavailable = Assert.Single(projections, item => !item.IsAvailable);
            Assert.Equal(scenario.Id, unavailable.InvestmentScenarioId);
            Assert.Null(unavailable.Presentation);
            Assert.Equal(3, projections.Count(item => item.IsAvailable));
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
            var database = await CreateSchemaAndSeedAsync(scope.ServiceProvider);
            database.GamblingTransactions.Add(Transaction(user, 123.45m, TransactionType.Loss));
            database.InvestmentScenarios.Add(new InvestmentScenario
            {
                Name = "Invalid rate", MinimumAmount = 1m, AnnualReturnRate = 101m
            });
            await database.SaveChangesAsync();
        }

        using var client = app.GetTestClient();
        using var login = await client.PostAsJsonAsync("/api/account/login",
            new { email = user.Email, password = AccountLockoutTests.Password });
        login.EnsureSuccessStatusCode();
        var body = await login.Content.ReadFromJsonAsync<Dictionary<string, string>>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", body!["token"]);
        var dashboard = await client.GetFromJsonAsync<DashboardDto>("/api/dashboard?years=3", DashboardJson);
        var investments = await client.GetFromJsonAsync<List<InvestmentPotentialDto>>("/api/investments/potential?years=3");

        Assert.NotNull(dashboard);
        Assert.NotNull(investments);
        Assert.Equal(5, investments.Count);
        Assert.Equal(123.45m, dashboard.TotalLost);
        Assert.Equal(1, dashboard.TotalTransactions);
        Assert.Equal("Invalid rate", Assert.Single(investments, item => !item.IsAvailable).InvestmentName);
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

    [PostgresFact]
    public async Task DashboardStatisticsAndProjectionsUseTheSameFilteredTransactions()
    {
        var connection = NewConnection();
        await using var app = await AccountLockoutTests.StartAsync(builder =>
            builder.Configuration["ConnectionStrings:DefaultConnection"] = connection);
        var user = await AccountLockoutTests.CreateUserAsync(app, "dashboard@example.test");
        var other = await AccountLockoutTests.CreateUserAsync(app, "other-dashboard@example.test");
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var database = await CreateSchemaAndSeedAsync(scope.ServiceProvider);
            database.GamblingTransactions.AddRange(
                Record(user, 100m, TransactionType.Loss, GamblingCategory.Casino, 2025, 11, 30, 23),
                Record(user, 37m, TransactionType.Loss, GamblingCategory.SportsBetting, 2025, 12, 1, 0),
                Record(user, 60m, TransactionType.Win, GamblingCategory.SportsBetting, 2026, 2, 15, 23),
                Record(user, 13m, TransactionType.Loss, GamblingCategory.Casino, 2026, 2, 15, 23),
                Record(user, 20m, TransactionType.Loss, GamblingCategory.Casino, 2026, 2, 16, 0),
                Record(user, 41m, TransactionType.Loss, GamblingCategory.Casino, 2099, 2, 16, 0),
                Record(other, 1000m, TransactionType.Loss, GamblingCategory.SportsBetting, 2025, 12, 1, 0));
            database.InvestmentScenarios.Add(new InvestmentScenario
            {
                Name = "Invalid rate", MinimumAmount = 1m, AnnualReturnRate = 101m
            });
            await database.SaveChangesAsync();
        }

        using var client = app.GetTestClient();
        using var login = await client.PostAsJsonAsync("/api/account/login",
            new { email = user.Email, password = AccountLockoutTests.Password });
        login.EnsureSuccessStatusCode();
        var body = await login.Content.ReadFromJsonAsync<Dictionary<string, string>>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", body!["token"]);

        const string period = "startDate=2025-12-01&endDate=2026-02-15";
        async Task<DashboardDto> ReadDashboard(string query) =>
            (await client.GetFromJsonAsync<DashboardDto>($"/api/dashboard?{query}", DashboardJson))!;

        var dashboard = await ReadDashboard(period);
        Assert.Equal((3, 60m, 50m, 10m), (dashboard.TotalTransactions, dashboard.TotalWon,
            dashboard.TotalLost, dashboard.NetResult));
        Assert.Equal((1, 2, 60m, 25m, 60m, 37m), (dashboard.WinCount, dashboard.LossCount,
            dashboard.AverageWin, dashboard.AverageLoss, dashboard.BiggestWin, dashboard.BiggestLoss));
        Assert.Equal(new[] { (2025, 12, 0m, 37m, -37m), (2026, 1, 0m, 0m, 0m), (2026, 2, 60m, 13m, 47m) },
            dashboard.MonthlyStatistics.Select(month => (month.Year, month.Month, month.TotalWon,
                month.TotalLost, month.NetResult)));
        Assert.Equal(new[] { (GamblingCategory.SportsBetting, 2, 60m, 37m), (GamblingCategory.Casino, 1, 0m, 13m) },
            dashboard.CategoryStatistics.Select(category => (category.Category, category.TotalTransactions,
                category.TotalWon, category.TotalLost)));
        Assert.Equal(dashboard.NetResult, dashboard.MonthlyStatistics.Sum(month => month.NetResult));
        Assert.Equal(dashboard.NetResult, dashboard.CategoryStatistics.Sum(category => category.NetResult));
        Assert.All(dashboard.InvestmentPotential, scenario => Assert.Equal(50m, scenario.InvestableAmount));
        Assert.Equal("Invalid rate", Assert.Single(dashboard.InvestmentPotential, scenario => !scenario.IsAvailable).InvestmentName);
        var etf = Assert.Single(dashboard.InvestmentPotential, scenario => scenario.InvestmentName == "Global ETF");
        Assert.Equal((50m, 53m), (etf.InvestedAmount, etf.EstimatedValue));

        var wins = await ReadDashboard($"{period}&type=Win");
        Assert.Equal((1, 60m, 0m, 60m), (wins.TotalTransactions, wins.TotalWon, wins.TotalLost, wins.NetResult));
        Assert.All(wins.MonthlyStatistics, month => Assert.Equal(0m, month.TotalLost));
        Assert.Equal(60m, Assert.Single(wins.CategoryStatistics).NetResult);
        Assert.All(wins.InvestmentPotential, scenario => Assert.Equal(0m, scenario.InvestableAmount));

        var category = await ReadDashboard($"{period}&category=SportsBetting");
        Assert.Equal((2, 37m, 23m), (category.TotalTransactions, category.TotalLost, category.NetResult));
        Assert.Equal(37m, category.MonthlyStatistics.Sum(month => month.TotalLost));
        Assert.Equal(37m, Assert.Single(category.CategoryStatistics).TotalLost);
        Assert.All(category.InvestmentPotential, scenario => Assert.Equal(37m, scenario.InvestableAmount));

        var losses = await ReadDashboard($"{period}&type=Loss&category=SportsBetting");
        Assert.Equal((1, 0m, 37m, -37m), (losses.TotalTransactions, losses.TotalWon, losses.TotalLost, losses.NetResult));
        Assert.Equal(-37m, losses.MonthlyStatistics.Sum(month => month.NetResult));
        Assert.Equal(-37m, Assert.Single(losses.CategoryStatistics).NetResult);
        Assert.All(losses.InvestmentPotential, scenario => Assert.Equal(37m, scenario.InvestableAmount));

        var empty = await ReadDashboard("startDate=2026-01-01&endDate=2026-01-31");
        Assert.Equal((0, 0m, 0m, 0m), (empty.TotalTransactions, empty.TotalWon, empty.TotalLost, empty.NetResult));
        Assert.Equal(0m, Assert.Single(empty.MonthlyStatistics).NetResult);
        Assert.Empty(empty.CategoryStatistics);
        Assert.All(empty.InvestmentPotential, scenario => Assert.Equal(0m, scenario.InvestableAmount));

        var allTime = await ReadDashboard("years=1");
        var investments = await client.GetFromJsonAsync<List<InvestmentPotentialDto>>("/api/investments/potential");
        Assert.Equal(211m, allTime.TotalLost);
        Assert.Equivalent(allTime.InvestmentPotential, investments, strict: true);

        var categories = await client.GetFromJsonAsync<List<CategoryStatisticsDto>>($"/api/dashboard/categories?{period}", DashboardJson);
        Assert.Equivalent(dashboard.CategoryStatistics, categories, strict: true);

        var before = DateTime.UtcNow.Year;
        var defaultMonths = await client.GetFromJsonAsync<List<MonthlyStatisticsDto>>("/api/dashboard/monthly");
        var defaultYear = Assert.Single(defaultMonths!.Select(month => month.Year).Distinct());
        Assert.InRange(defaultYear, before, DateTime.UtcNow.Year);
        Assert.Equal(Enumerable.Range(1, 12), defaultMonths!.Select(month => month.Month));
        var explicitMonths = await client.GetFromJsonAsync<List<MonthlyStatisticsDto>>("/api/dashboard/monthly?year=2025");
        Assert.Equal(Enumerable.Range(1, 12), explicitMonths!.Select(month => month.Month));
        Assert.All(explicitMonths!, month => Assert.Equal(2025, month.Year));
        Assert.Equal(137m, explicitMonths!.Sum(month => month.TotalLost));
    }

    [PostgresFact]
    public async Task CompoundProjectionsMatchIndependentReferencesAtSupportedHorizons()
    {
        await using var services = CreateServices(NewConnection());
        await using var scope = services.CreateAsyncScope();
        var database = await CreateSchemaAndSeedAsync(scope.ServiceProvider);
        var user = new AppUser { UserName = "projection-user" };
        database.GamblingTransactions.Add(Transaction(user, 123.45m, TransactionType.Loss));
        await database.SaveChangesAsync();
        var service = new InvestmentsService(database, NullLogger<InvestmentsService>.Instance);

        // Independent rational-power reference values, rounded only for these cent assertions.
        (int Years, string[] Values, string[] Profits)[] references =
        [
            (1, ["123.45", "125.30", "102.50", "106.00"], ["0.00", "1.85", "2.50", "6.00"]),
            (5, ["123.45", "132.99", "113.14", "133.82"], ["0.00", "9.54", "13.14", "33.82"]),
            (10, ["123.45", "143.27", "128.01", "179.08"], ["0.00", "19.82", "28.01", "79.08"]),
            (50, ["123.45", "259.89", "343.71", "1,842.02"], ["0.00", "136.44", "243.71", "1,742.02"])
        ];
        string[] names = ["Emergency Savings", "Savings Account", "Government Bonds", "Global ETF"];
        foreach (var (years, values, profits) in references)
        {
            var results = await service.GetInvestmentPotentialAsync(user.Id, years);
            for (var index = 0; index < names.Length; index++)
            {
                var item = Assert.Single(results, row => row.InvestmentName == names[index]);
                Assert.True(item.IsAvailable);
                var presentation = Assert.IsType<InvestmentProjectionPresentation>(item.Presentation);
                Assert.Equal(values[index], presentation.EstimatedValue);
                Assert.Equal(profits[index], presentation.EstimatedProfit);
                Assert.Equal(index < 2 ? 123.45m : 100m, item.InvestedAmount);
                Assert.Equal(item.EstimatedValue - item.InvestedAmount, item.EstimatedProfit);
                Assert.Equal(123.45m, item.InvestedAmount + item.UninvestedAmount);
                if (years == 1 && index == 1)
                {
                    Assert.Equal(125.30175m, item.EstimatedValue);
                    Assert.Equal(1.85175m, item.EstimatedProfit);
                }
            }
        }
    }

    [PostgresFact]
    public async Task MonetaryPresentationUsesOneExplicitRoundingStepForFractionalCents()
    {
        await using var services = CreateServices(NewConnection());
        await using var scope = services.CreateAsyncScope();
        var database = await CreateSchemaAndSeedAsync(scope.ServiceProvider);
        var user = new AppUser { UserName = "rounding-user" };
        var loss = Transaction(user, 51m, TransactionType.Loss);
        database.GamblingTransactions.Add(loss);
        var savings = await database.InvestmentScenarios.SingleAsync(row => row.Name == "Savings Account");
        await database.SaveChangesAsync();
        var service = new InvestmentsService(database, NullLogger<InvestmentsService>.Instance);

        (decimal Principal, decimal Rate, decimal RawValue, string PrincipalText, string Value, string Profit)[] cases =
        [
            (51m, 1.5m, 51.765m, "51.00", "51.77", "0.77"),
            (53m, -1.5m, 52.205m, "53.00", "52.21", "-0.79"),
            (50.074m, 1.5m, 50.825110m, "50.07", "50.83", "0.76"),
            (50.005m, 0m, 50.005m, "50.01", "50.01", "0.00")
        ];
        foreach (var (principal, rate, rawValue, principalText, value, profit) in cases)
        {
            loss.Amount = principal;
            savings.AnnualReturnRate = rate;
            await database.SaveChangesAsync();
            var results = await service.GetInvestmentPotentialAsync(user.Id, 1);
            var item = Assert.Single(results, row => row.InvestmentScenarioId == savings.Id);
            Assert.Equal(rawValue, item.EstimatedValue);
            Assert.Equal(rawValue - principal, item.EstimatedProfit);
            var presentation = Assert.IsType<InvestmentProjectionPresentation>(item.Presentation);
            Assert.Equal(principalText, presentation.InvestedAmount);
            Assert.Equal(value, presentation.EstimatedValue);
            Assert.Equal(profit, presentation.EstimatedProfit);
        }
    }

    [PostgresFact]
    public async Task RateBoundariesAndOverflowsOnlyAffectTheRelevantScenario()
    {
        await using var services = CreateServices(NewConnection());
        await using var scope = services.CreateAsyncScope();
        var database = await CreateSchemaAndSeedAsync(scope.ServiceProvider);
        var user = new AppUser { UserName = "boundary-user" };
        var loss = Transaction(user, 100m, TransactionType.Loss);
        var totalLoss = new InvestmentScenario { Name = "Total loss", MinimumAmount = 1m, AnnualReturnRate = -100m };
        var doubling = new InvestmentScenario { Name = "Doubling", MinimumAmount = 1m, AnnualReturnRate = 100m };
        var units = new InvestmentScenario { Name = "Tiny increment", MinimumAmount = 1m, InvestmentIncrement = 0.000000001m };
        var invalidLow = new InvestmentScenario { Name = "Invalid low rate", MinimumAmount = 1m, AnnualReturnRate = -100.01m };
        var invalidHigh = new InvestmentScenario { Name = "Invalid high rate", MinimumAmount = 1m, AnnualReturnRate = 100.01m };
        database.AddRange(loss, totalLoss, doubling, units, invalidLow, invalidHigh);
        await database.SaveChangesAsync();
        var service = new InvestmentsService(database, NullLogger<InvestmentsService>.Instance);

        var results = await service.GetInvestmentPotentialAsync(user.Id, 50);
        InvestmentPotentialDto Get(InvestmentScenario scenario) =>
            Assert.Single(results, result => result.InvestmentScenarioId == scenario.Id);
        Assert.True(Get(totalLoss).IsAvailable);
        Assert.Equal(0m, Get(totalLoss).EstimatedValue);
        Assert.Equal(-100m, Get(totalLoss).EstimatedProfit);
        Assert.Equal(112589990684262400m, Get(doubling).EstimatedValue);
        Assert.All(new[] { units, invalidLow, invalidHigh }, scenario =>
        {
            Assert.False(Get(scenario).IsAvailable);
            Assert.Null(Get(scenario).Presentation);
        });

        loss.Amount = 10_000_000_000_000_000m;
        await database.SaveChangesAsync();
        results = await service.GetInvestmentPotentialAsync(user.Id, 50);
        Assert.False(Get(doubling).IsAvailable);
        Assert.Null(Get(doubling).Presentation);
        Assert.True(Get(totalLoss).IsAvailable);
        Assert.Equal(0m, Get(totalLoss).EstimatedValue);

        loss.Amount = 0m;
        await database.SaveChangesAsync();
        results = await service.GetInvestmentPotentialAsync(user.Id, 50);
        Assert.True(Get(doubling).IsAvailable);
        Assert.Equal(0m, Get(doubling).EstimatedValue);
        Assert.Equal(0m, Get(doubling).EstimatedProfit);
        Assert.False(Get(invalidLow).IsAvailable);
    }

    private static void AssertAllocation(InvestmentPotentialDto result, decimal budget, decimal allocated,
        decimal minimum, decimal? increment)
    {
        Assert.True(result.IsAvailable);
        Assert.NotNull(result.Presentation);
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

    private static GamblingTransaction Record(AppUser user, decimal amount, TransactionType type,
        GamblingCategory category, int year, int month, int day, int hour) =>
        new()
        {
            User = user, Amount = amount, Type = type, Category = category,
            TransactionDate = new DateTime(year, month, day, hour, 0, 0, DateTimeKind.Utc),
            CreatedAt = DateTime.UtcNow
        };

    [PostgresFact]
    public async Task ExpandedCatalogIsAtomicIdempotentAndPreservesLegacyValues()
    {
        await using var services = CreateServices(NewConnection());
        await using var scope = services.CreateAsyncScope();
        var database = await CreateSchemaAndSeedAsync(scope.ServiceProvider);
        var original = await database.InvestmentScenarios.OrderBy(x => x.Id).ToListAsync();
        original[0].Description = "Existing custom description";
        await database.SaveChangesAsync();

        await using var first = services.CreateAsyncScope();
        await using var second = services.CreateAsyncScope();
        await Task.WhenAll(InvestmentScenarioSeeder.SeedExpandedAsync(first.ServiceProvider),
            InvestmentScenarioSeeder.SeedExpandedAsync(second.ServiceProvider));
        await InvestmentScenarioSeeder.SeedExpandedAsync(scope.ServiceProvider);

        var expanded = await database.InvestmentScenarios.AsNoTracking().OrderBy(x => x.Id).ToListAsync();
        Assert.Equal(8, expanded.Count);
        Assert.Equal(8, expanded.Select(x => x.Name).Distinct().Count());
        Assert.Equivalent(original, expanded.Take(4));
        Assert.False(database.Database.HasPendingModelChanges());
    }

    [PostgresFact]
    public async Task ExpandedSeedOnEmptyDatabaseWritesEightRows()
    {
        await using var services = CreateServices(NewConnection());
        await using var scope = services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await database.Database.EnsureCreatedAsync();
        await InvestmentScenarioSeeder.SeedExpandedAsync(scope.ServiceProvider);
        Assert.Equal(8, await database.InvestmentScenarios.CountAsync());
    }

    [PostgresFact]
    public async Task ExpandedSeedRollsBackWhenADatabaseWriteFails()
    {
        await using var services = CreateServices(NewConnection());
        await using var scope = services.CreateAsyncScope();
        var database = await CreateSchemaAndSeedAsync(scope.ServiceProvider);
        await database.Database.ExecuteSqlRawAsync(
            """ALTER TABLE "InvestmentScenarios" ADD CHECK ("Name" <> 'Gold')""");
        await Assert.ThrowsAsync<DbUpdateException>(() => InvestmentScenarioSeeder.SeedExpandedAsync(scope.ServiceProvider));
        Assert.Equal(4, await database.InvestmentScenarios.CountAsync());
    }

    [PostgresFact]
    public async Task ExpandedSeedRefusesConflictingExistingScenario()
    {
        await using var services = CreateServices(NewConnection());
        await using var scope = services.CreateAsyncScope();
        var database = await CreateSchemaAndSeedAsync(scope.ServiceProvider);
        database.InvestmentScenarios.Add(new InvestmentScenario { Name = " gold ", MinimumAmount = 20m });
        await database.SaveChangesAsync();
        await Assert.ThrowsAsync<InvalidOperationException>(
            () => InvestmentScenarioSeeder.SeedExpandedAsync(scope.ServiceProvider));
        Assert.Equal(5, await database.InvestmentScenarios.CountAsync());
        Assert.Equal(20m, (await database.InvestmentScenarios.SingleAsync(x => x.Name == " gold ")).MinimumAmount);
    }

    [PostgresFact]
    public async Task HorizonEndpointUsesOneBudgetSnapshotAndPreservesLegacyHorizons()
    {
        var counter = new ProjectionQueryCounter();
        await using var app = await AccountLockoutTests.StartAsync(builder =>
        {
            builder.Configuration["ConnectionStrings:DefaultConnection"] = NewConnection();
            builder.Services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(counter));
        });
        var owner = await AccountLockoutTests.CreateUserAsync(app, "projection-owner@example.test");
        var other = await AccountLockoutTests.CreateUserAsync(app, "projection-other@example.test");
        using var anonymous = app.GetTestClient();
        using var denied = await anonymous.GetAsync("/api/investments/horizons");
        Assert.Equal(System.Net.HttpStatusCode.Unauthorized, denied.StatusCode);

        await using (var scope = app.Services.CreateAsyncScope())
        {
            var database = await CreateSchemaAndSeedAsync(scope.ServiceProvider);
            await InvestmentScenarioSeeder.SeedExpandedAsync(scope.ServiceProvider);
            database.GamblingTransactions.AddRange(Transaction(owner, 1000m, TransactionType.Loss),
                Transaction(owner, -50m, TransactionType.Loss), Transaction(owner, 250m, TransactionType.Win),
                Transaction(other, 50m, TransactionType.Loss));
            await database.SaveChangesAsync();
        }

        using var client = await TransactionValidationTests.SignInAsync(app, owner);
        counter.Reads = 0;
        using var response = await client.GetAsync("/api/investments/horizons");
        response.EnsureSuccessStatusCode();
        Assert.Equal(2, counter.Reads);
        Assert.True(response.Headers.CacheControl?.NoStore);
        var snapshot = await response.Content.ReadFromJsonAsync<InvestmentHorizonsDto>();
        Assert.NotNull(snapshot);
        Assert.Equal("1,000.00", snapshot.Budget);
        Assert.Equal("EUR", snapshot.Currency);
        Assert.Equal(new[] { 1, 5, 10, 25, 50 }, snapshot.Horizons);
        string[][] expected =
        [
            ["Emergency Savings", "1,000.00", "1,000.00", "1,000.00", "1,000.00", "1,000.00"],
            ["Savings Account", "1,015.00", "1,077.28", "1,160.54", "1,450.95", "2,105.24"],
            ["Government Bonds", "1,025.00", "1,131.41", "1,280.08", "1,853.94", "3,437.11"],
            ["Global ETF", "1,060.00", "1,338.23", "1,790.85", "4,291.87", "18,420.15"],
            ["S&P 500", "1,080.00", "1,469.33", "2,158.92", "6,848.48", "46,901.61"],
            ["Gold", "1,040.00", "1,216.65", "1,480.24", "2,665.84", "7,106.68"],
            ["NASDAQ-100", "1,100.00", "1,610.51", "2,593.74", "10,834.71", "117,390.85"],
            ["Real Estate ETF (REIT)", "1,060.00", "1,338.23", "1,790.85", "4,291.87", "18,420.15"],
        ];
        Assert.Equal(expected.Select(row => row[0]), snapshot.Scenarios.Select(row => row.Name));
        Assert.Equal(8, snapshot.Scenarios.Select(row => row.Id).Distinct().Count());
        foreach (var (card, index) in snapshot.Scenarios.Select((card, index) => (card, index)))
        {
            Assert.Equal(expected[index].Skip(1), card.Projections.Select(x => x.Presentation!.EstimatedValue));
            Assert.All(card.Projections, x =>
            {
                Assert.Equal(card.Id, x.InvestmentScenarioId);
                Assert.Equal(1000m, x.InvestedAmount);
                Assert.Equal(0m, x.UninvestedAmount);
                Assert.Equal(x.EstimatedValue - x.InvestedAmount, x.EstimatedProfit);
            });
        }

        using var otherClient = await TransactionValidationTests.SignInAsync(app, other);
        var otherSnapshot = await otherClient.GetFromJsonAsync<InvestmentHorizonsDto>("/api/investments/horizons");
        Assert.Equal("50.00", otherSnapshot!.Budget);
        Assert.Equal(0m, otherSnapshot.Scenarios[2].Projections[0].InvestedAmount);
        var legacy = await client.GetFromJsonAsync<List<InvestmentPotentialDto>>("/api/investments/potential?years=3");
        Assert.All(legacy!, projection => Assert.Equal(3, projection.Years));
        Assert.Equal(System.Net.HttpStatusCode.BadRequest,
            (await client.GetAsync("/api/investments/potential?years=51")).StatusCode);
    }

    private sealed class ProjectionQueryCounter : Microsoft.EntityFrameworkCore.Diagnostics.DbCommandInterceptor
    {
        public int Reads { get; set; }
        public override ValueTask<Microsoft.EntityFrameworkCore.Diagnostics.InterceptionResult<System.Data.Common.DbDataReader>>
            ReaderExecutingAsync(System.Data.Common.DbCommand command,
                Microsoft.EntityFrameworkCore.Diagnostics.CommandEventData eventData,
                Microsoft.EntityFrameworkCore.Diagnostics.InterceptionResult<System.Data.Common.DbDataReader> result,
                CancellationToken cancellationToken = default)
        {
            Reads++;
            return base.ReaderExecutingAsync(command, eventData, result, cancellationToken);
        }
    }

    private static async Task<AppDbContext> CreateSchemaAndSeedAsync(IServiceProvider services)
    {
        var database = services.GetRequiredService<AppDbContext>();
        Assert.False(database.Database.HasPendingModelChanges());
        await database.Database.EnsureCreatedAsync();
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
