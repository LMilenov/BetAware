using System.Data;
using API.Entities.Investments;
using Microsoft.EntityFrameworkCore;

namespace API.Data;

public static class InvestmentScenarioSeeder
{
    // Stable application-specific key, scoped to this transaction and database.
    private const long SeedLock = 0x4265744177617265;

    public static async Task SeedAsync(IServiceProvider services, CancellationToken cancellationToken = default)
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

        await context.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }
}
