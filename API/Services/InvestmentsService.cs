using API.Data;
using API.DTOs.Investments;
using API.Interfaces;
using Microsoft.EntityFrameworkCore;
using API.Enums;

namespace API.Services;

public class InvestmentsService(AppDbContext context) : IInvestmentsService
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
                Currency = x.Currency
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
                Currency = x.Currency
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

        var scenarios = await context.InvestmentScenarios
            .Where(x => x.IsActive)
            .ToListAsync();

        return scenarios.Select(x =>
        {
            if (x.MinimumAmount <= 0 || x.InvestmentIncrement is <= 0)
            {
                throw new InvalidOperationException("Investment scenario thresholds and configured increments must be positive.");
            }

            var shortfall = Math.Max(0m, x.MinimumAmount - totalLosses);
            var possibleUnits = 0;
            var investedAmount = 0m;
            if (shortfall == 0)
            {
                if (x.InvestmentIncrement is decimal increment)
                {
                    possibleUnits = (int)decimal.Floor(totalLosses / increment);
                    investedAmount = possibleUnits * increment;
                }
                else
                {
                    investedAmount = totalLosses;
                }
            }

            var estimatedValue = investedAmount * (decimal)Math.Pow(
                1 + (double)(x.AnnualReturnRate / 100),
                years);

            var estimatedProfit = estimatedValue - investedAmount;

            return new InvestmentPotentialDto
            {
                InvestmentScenarioId = x.Id,
                InvestmentName = x.Name,
                TotalLosses = totalLosses,
                InvestableAmount = totalLosses,
                MinimumAmount = x.MinimumAmount,
                InvestmentIncrement = x.InvestmentIncrement,
                AmountRequiredToReachMinimum = shortfall,
                PossibleUnits = possibleUnits,
                InvestedAmount = investedAmount,
                UninvestedAmount = totalLosses - investedAmount,
                EstimatedProfit = estimatedProfit,
                EstimatedValue = estimatedValue,
                AnnualReturnRate = x.AnnualReturnRate,
                Currency = x.Currency,
                Years = years
            };
        }).ToList();
    }
}