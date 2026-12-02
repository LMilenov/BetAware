using System.Data;
using API.Entities.Investments;
using Microsoft.EntityFrameworkCore;

namespace API.Data;

public static class InvestmentScenarioSeeder
{
    // Stable application-specific key, scoped to this transaction and database.
    private const long SeedLock = 0x4265744177617265;

    public static Task SeedAsync(IServiceProvider services, CancellationToken cancellationToken = default) =>
        SeedCatalogAsync(services, includeExpansion: false, cancellationToken);

    internal static Task SeedExpandedAsync(IServiceProvider services, CancellationToken cancellationToken = default) =>
        SeedCatalogAsync(services, includeExpansion: true, cancellationToken);

    private static async Task SeedCatalogAsync(
        IServiceProvider services, bool includeExpansion, CancellationToken cancellationToken)
    {
        var context = services.GetRequiredService<AppDbContext>();

        var scenarios = new[]
        {
            new InvestmentScenario
            {
                Name = "Emergency Savings",
                Description = "Illustrative emergency savings scenario. For demonstration purposes only.",
                MinimumAmount = 10m,
                AnnualReturnRate = 0m,
                Currency = ApplicationCurrency.Code,
                IsActive = true
            },
            new InvestmentScenario
            {
                Name = "Savings Account",
                Description = "Illustrative savings account scenario. The assumed return is not guaranteed.",
                MinimumAmount = 50m,
                AnnualReturnRate = 1.5m,
                Currency = ApplicationCurrency.Code,
                IsActive = true
            },
            new InvestmentScenario
            {
                Name = "Government Bonds",
                Description = "Illustrative government bonds scenario. The assumed return is not guaranteed.",
                MinimumAmount = 100m,
                InvestmentIncrement = 100m,
                AnnualReturnRate = 2.5m,
                Currency = ApplicationCurrency.Code,
                IsActive = true
            },
            new InvestmentScenario
            {
                Name = "Global ETF",
                Description = "Illustrative diversified ETF scenario. The assumed return is not guaranteed.",
                MinimumAmount = 25m,
                InvestmentIncrement = 25m,
                AnnualReturnRate = 6m,
                Currency = ApplicationCurrency.Code,
                IsActive = true
            }
        };

        await using var transaction = await context.Database.BeginTransactionAsync(
            IsolationLevel.ReadCommitted, cancellationToken);
        await context.Database.ExecuteSqlRawAsync("SET LOCAL lock_timeout = '5s'", cancellationToken);
        await context.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock({SeedLock})", cancellationToken);

        var defaultNames = scenarios.Select(scenario => scenario.Name).ToArray();
        var existingNames = await context.InvestmentScenarios
            .Where(scenario => defaultNames.Contains(scenario.Name))
            .Select(scenario => scenario.Name)
            .ToListAsync(cancellationToken);
        foreach (var scenario in scenarios.Where(scenario => !existingNames.Contains(scenario.Name)))
        {
            context.InvestmentScenarios.Add(scenario);
        }

        if (includeExpansion)
        {
            await AddExpansionAsync(context, cancellationToken);
        }

        await context.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    private static async Task AddExpansionAsync(AppDbContext context, CancellationToken cancellationToken)
    {
        var expansion = new[]
        {
            ExpandedScenario("S&P 500", 8m,
                "Broad US large-company equity illustration. Equity, concentration and currency risks apply."),
            ExpandedScenario("Gold", 4m,
                "Hypothetical gold price appreciation. Gold pays no interest or dividends, and its price can fall."),
            ExpandedScenario("NASDAQ-100", 10m,
                "Large Nasdaq-listed non-financial companies. Concentrated equity exposure can amplify losses."),
            ExpandedScenario("Real Estate ETF (REIT)", 6m,
                "Listed real estate equities. Property markets, equity markets and interest rates affect results.")
        };

        var names = expansion.Select(x => x.Name.ToLowerInvariant()).ToArray();
        var existing = await context.InvestmentScenarios
            .Where(x => names.Contains(x.Name.Trim().ToLower()))
            .ToListAsync(cancellationToken);

        foreach (var scenario in expansion)
        {
            var matches = existing.Where(x =>
                string.Equals(x.Name.Trim(), scenario.Name, StringComparison.OrdinalIgnoreCase)).ToArray();
            if (matches.Length == 0)
            {
                context.InvestmentScenarios.Add(scenario);
                continue;
            }

            if (matches.Length != 1 || !MatchesDefinition(matches[0], scenario))
            {
                throw new InvalidOperationException("The investment expansion conflicts with an existing scenario.");
            }
        }
    }

    private static bool MatchesDefinition(InvestmentScenario existing, InvestmentScenario expected) =>
        existing.Name == expected.Name &&
        existing.Description == expected.Description &&
        existing.AnnualReturnRate == expected.AnnualReturnRate &&
        existing.MinimumAmount == expected.MinimumAmount &&
        existing.InvestmentIncrement == expected.InvestmentIncrement &&
        existing.Currency == expected.Currency &&
        existing.IsActive == expected.IsActive;

    private static InvestmentScenario ExpandedScenario(string name, decimal rate, string description) => new()
    {
        Name = name,
        Description = description,
        AnnualReturnRate = rate,
        MinimumAmount = 25m,
        Currency = ApplicationCurrency.Code
    };
}
