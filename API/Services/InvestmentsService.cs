using System.Globalization;
using API.Data;
using API.DTOs.Investments;
using API.Entities.Investments;
using API.Interfaces;
using Microsoft.EntityFrameworkCore;
using API.Enums;

namespace API.Services;

public class InvestmentsService(AppDbContext context, ILogger<InvestmentsService> logger) : IInvestmentsService
{
    public async Task<List<InvestmentScenarioDto>>GetInvestmentScenariosAsync()
    {
        return await context.InvestmentScenarios
            .Where(x => x.IsActive)
            .Select(x => new InvestmentScenarioDto
            {
                Id = x.Id,
                Name = x.Name,
                Description = x.Description,
                MinimumAmount = x.MinimumAmount,
                InvestmentIncrement = x.InvestmentIncrement,
                AnnualReturnRate = x.AnnualReturnRate,
                Currency = ApplicationCurrency.DisplayCode(x.Currency)
            })
            .ToListAsync();
    }

    public async Task<InvestmentScenarioDto?>GetInvestmentScenarioAsync(int id)
    {
        return await context.InvestmentScenarios
            .Where(x =>
                x.Id == id &&
                x.IsActive)
            .Select(x => new InvestmentScenarioDto
            {
                Id = x.Id,
                Name = x.Name,
                Description = x.Description,
                MinimumAmount = x.MinimumAmount,
                InvestmentIncrement = x.InvestmentIncrement,
                AnnualReturnRate = x.AnnualReturnRate,
                Currency = ApplicationCurrency.DisplayCode(x.Currency)
            })
            .FirstOrDefaultAsync();
    }

    public async Task<List<InvestmentPotentialDto>>GetInvestmentPotentialAsync(string userId, int years)
    {
        var totalLosses = await context.GamblingTransactions
            .Where(x =>
                x.UserId == userId &&
                x.Type == TransactionType.Loss)
            .SumAsync(x => (decimal?)x.Amount) ?? 0;

        return await GetInvestmentPotentialForBudgetAsync(totalLosses, years);
    }

    public async Task<List<InvestmentPotentialDto>> GetInvestmentPotentialForBudgetAsync(decimal budget, int years)
    {
        var scenarios = await context.InvestmentScenarios
            .Where(x => x.IsActive)
            .ToListAsync();

        return scenarios.Select(scenario => CalculateProjection(scenario, budget, years)).ToList();
    }

    private static readonly IReadOnlyList<int> Horizons = Array.AsReadOnly(new[] { 1, 5, 10, 25, 50 });

    public async Task<InvestmentHorizonsDto?> GetInvestmentHorizonsAsync(
        string userId, CancellationToken cancellationToken)
    {
        var summary = await context.GamblingTransactions
            .Where(x => x.UserId == userId)
            .GroupBy(_ => 1)
            .Select(group => new
            {
                Budget = group.Sum(x => x.Type == TransactionType.Loss && x.Amount > 0 ? x.Amount : 0m).ToString(),
                Undated = group.Count(x => x.TransactionDate == DateTime.MinValue || x.TransactionDate == DateTime.MaxValue)
            })
            .SingleOrDefaultAsync(cancellationToken);

        var budget = 0m;
        if (summary is not null &&
            !decimal.TryParse(summary.Budget, NumberStyles.Number, CultureInfo.InvariantCulture, out budget))
        {
            return null;
        }

        var scenarios = await context.InvestmentScenarios.AsNoTracking()
            .Where(x => x.IsActive)
            .OrderBy(x => x.Id)
            .ToListAsync(cancellationToken);

        var results = scenarios.Select(scenario => new InvestmentHorizonScenario(
            scenario.Id, scenario.Name, scenario.Description, ExistingRisk(scenario.Name),
            Horizons.Select(years => CalculateProjection(scenario, budget, years)).ToArray())).ToArray();

        return new InvestmentHorizonsDto(
            ApplicationCurrency.Code, FormatMoney(RoundToCent(budget)), summary?.Undated ?? 0, Horizons, results);
    }

    private static string? ExistingRisk(string name) => name switch
    {
        "Emergency Savings" => "Inflation can reduce purchasing power.",
        "Savings Account" => "Rates and account terms can change.",
        "Government Bonds" => "Bond values can fluctuate with maturity, yields and interest rates.",
        "Global ETF" => "Equity and currency risk, with possible overlap with other equity scenarios.",
        _ => null
    };

    private InvestmentPotentialDto CalculateProjection(InvestmentScenario scenario, decimal budget, int years)
    {
        var projection = new InvestmentPotentialDto
        {
            InvestmentScenarioId = scenario.Id,
            InvestmentName = scenario.Name,
            TotalLosses = budget,
            InvestableAmount = budget,
            MinimumAmount = scenario.MinimumAmount,
            InvestmentIncrement = scenario.InvestmentIncrement,
            UninvestedAmount = budget,
            AnnualReturnRate = scenario.AnnualReturnRate,
            Currency = ApplicationCurrency.DisplayCode(scenario.Currency),
            Years = years
        };

        if (!ApplicationCurrency.IsSupported(scenario.Currency))
        {
            return Unavailable(projection, "scenario currency is incompatible with the EUR budget");
        }

        if (scenario.MinimumAmount <= 0 || scenario.InvestmentIncrement is <= 0)
        {
            return Unavailable(projection, "minimum or increment is not positive");
        }

        if (scenario.AnnualReturnRate is < -100m or > 100m)
        {
            return Unavailable(projection, "annual return is outside the illustrative range");
        }

        try
        {
            var shortfall = Math.Max(0m, scenario.MinimumAmount - budget);
            var possibleUnits = 0;
            var principal = 0m;
            if (shortfall == 0)
            {
                if (scenario.InvestmentIncrement is decimal increment)
                {
                    var units = decimal.Floor(budget / increment);
                    if (units > int.MaxValue)
                    {
                        return Unavailable(projection, "unit count exceeds the supported range");
                    }

                    possibleUnits = (int)units;
                    principal = possibleUnits * increment;
                }
                else
                {
                    principal = budget;
                }
            }

            var futureValue = principal;
            if (principal != 0m && scenario.AnnualReturnRate != 0m)
            {
                var annualFactor = 1m + scenario.AnnualReturnRate / 100m;
                for (var year = 0; year < years; year++)
                {
                    futureValue *= annualFactor;
                }
            }

            var presentation = CreatePresentation(projection, shortfall, principal, futureValue);
            projection.AmountRequiredToReachMinimum = shortfall;
            projection.PossibleUnits = possibleUnits;
            projection.InvestedAmount = principal;
            projection.UninvestedAmount = budget - principal;
            projection.EstimatedValue = futureValue;
            projection.EstimatedProfit = futureValue - principal;
            projection.Presentation = presentation;
            projection.IsAvailable = true;
            return projection;
        }
        catch (OverflowException)
        {
            return Unavailable(projection, "allocation or projection exceeds the supported numeric range");
        }
    }

    private InvestmentPotentialDto Unavailable(InvestmentPotentialDto projection, string reason)
    {
        logger.LogWarning("Investment projection for scenario {ScenarioId} is unavailable: {Reason}.",
            projection.InvestmentScenarioId, reason);
        return projection;
    }

    private static InvestmentProjectionPresentation CreatePresentation(
        InvestmentPotentialDto projection, decimal shortfall, decimal principal, decimal futureValue)
    {
        var displayedBudget = RoundToCent(projection.InvestableAmount);
        var displayedPrincipal = RoundToCent(principal);
        var displayedValue = RoundToCent(futureValue);
        return new InvestmentProjectionPresentation(
            FormatMoney(displayedBudget),
            FormatMoney(RoundToCent(projection.MinimumAmount)),
            projection.InvestmentIncrement is decimal increment ? FormatMoney(RoundToCent(increment)) : null,
            FormatMoney(RoundToCent(shortfall)),
            FormatMoney(displayedPrincipal),
            FormatMoney(displayedBudget - displayedPrincipal),
            FormatMoney(displayedValue),
            FormatMoney(displayedValue - displayedPrincipal));
    }

    private static decimal RoundToCent(decimal amount) => decimal.Round(amount, 2, MidpointRounding.AwayFromZero);

    private static string FormatMoney(decimal amount) => amount.ToString("N2", CultureInfo.InvariantCulture);
}
