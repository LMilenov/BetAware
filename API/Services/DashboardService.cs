using API.Data;
using API.DTOs.Dashboard;
using API.Entities;
using API.Enums;
using API.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace API.Services;

public class DashboardService(AppDbContext context, IInvestmentsService investmentsService) : IDashboardService
{
    public async Task<DashboardDto> GetDashboardAsync(
        string userId,
        DateTime? startDate = null,
        DateTime? endDate = null,
        TransactionType? type = null,
        GamblingCategory? category = null,
        int years = 1)
    {
        var query = context.GamblingTransactions
            .Where(x => x.UserId == userId)
            .AsQueryable();

        if (startDate.HasValue)
        {
            var startDateUtc = DateTime.SpecifyKind(
                startDate.Value,
                DateTimeKind.Utc
            );

            query = query.Where(
                x => x.TransactionDate >= startDateUtc
            );
        }

        if (endDate.HasValue)
        {
            var endDateUtc = DateTime.SpecifyKind(
                endDate.Value.Date.AddDays(1),
                DateTimeKind.Utc
            );

            query = query.Where(
                x => x.TransactionDate < endDateUtc
            );
        }

        if (type.HasValue)
        {
            query = query.Where(x => x.Type == type.Value);
        }

        if (category.HasValue)
        {
            query = query.Where(x => x.Category == category.Value);
        }

        var transactions = await query.ToListAsync();

        var totalWon = transactions
            .Where(x => x.Type == TransactionType.Win)
            .Sum(x => x.Amount);

        var totalLost = transactions
            .Where(x => x.Type == TransactionType.Loss)
            .Sum(x => x.Amount);

        var winCount = transactions
            .Count(x => x.Type == TransactionType.Win);

        var lossCount = transactions
            .Count(x => x.Type == TransactionType.Loss);

        var averageWin = winCount > 0
            ? totalWon / winCount
            : 0;

        var averageLoss = lossCount > 0
            ? totalLost / lossCount
            : 0;

        var biggestWin = transactions
            .Where(x => x.Type == TransactionType.Win)
            .Select(x => x.Amount)
            .DefaultIfEmpty(0)
            .Max();

        var biggestLoss = transactions
            .Where(x => x.Type == TransactionType.Loss)
            .Select(x => x.Amount)
            .DefaultIfEmpty(0)
            .Max();

        var winRate = transactions.Count > 0
            ? Math.Round(
                (decimal)winCount / transactions.Count * 100,
                2
            )
            : 0;
        var investmentPotential =
            await investmentsService.GetInvestmentPotentialForBudgetAsync(totalLost, years);

        return new DashboardDto
        {
            TotalTransactions = transactions.Count,
            TotalWon = totalWon,
            TotalLost = totalLost,
            NetResult = totalWon - totalLost,

            WinCount = winCount,
            LossCount = lossCount,
            WinRate = winRate,

            AverageWin = averageWin,
            AverageLoss = averageLoss,

            BiggestWin = biggestWin,
            BiggestLoss = biggestLoss,

            MonthlyStatistics = BuildMonthlyStatistics(transactions, startDate, endDate),
            CategoryStatistics = BuildCategoryStatistics(transactions),
            InvestmentPotential = investmentPotential
        };
    }

    public async Task<List<MonthlyStatisticsDto>> GetMonthlyStatisticsAsync(
        string userId,
        int year)
    {
        var transactions = await context.GamblingTransactions
            .Where(x =>
                x.UserId == userId &&
                x.TransactionDate.Year == year)
            .ToListAsync();

        return BuildMonthlyStatistics(transactions, new DateTime(year, 1, 1), new DateTime(year, 12, 31));
    }


    public async Task<List<CategoryStatisticsDto>> GetCategoryStatisticsAsync(
        string userId,
        DateTime? startDate = null,
        DateTime? endDate = null)
    {
        var query = context.GamblingTransactions
            .Where(x => x.UserId == userId)
            .AsQueryable();

        if (startDate.HasValue)
        {
            var startDateUtc = DateTime.SpecifyKind(
                startDate.Value,
                DateTimeKind.Utc
            );

            query = query.Where(
                x => x.TransactionDate >= startDateUtc
            );
        }

        if (endDate.HasValue)
        {
            var endDateUtc = DateTime.SpecifyKind(
                endDate.Value.Date.AddDays(1),
                DateTimeKind.Utc
            );

            query = query.Where(
                x => x.TransactionDate < endDateUtc
            );
        }

        var transactions = await query.ToListAsync();

        return BuildCategoryStatistics(transactions);
    }

    private static List<MonthlyStatisticsDto> BuildMonthlyStatistics(
        List<GamblingTransaction> transactions,
        DateTime? startDate,
        DateTime? endDate)
    {
        var statistics = transactions
            .GroupBy(x => (x.TransactionDate.Year, x.TransactionDate.Month))
            .ToDictionary(group => group.Key, group =>
            {
                var won = group.Where(x => x.Type == TransactionType.Win).Sum(x => x.Amount);
                var lost = group.Where(x => x.Type == TransactionType.Loss).Sum(x => x.Amount);
                return new MonthlyStatisticsDto
                {
                    Year = group.Key.Year,
                    Month = group.Key.Month,
                    TotalWon = won,
                    TotalLost = lost,
                    NetResult = won - lost
                };
            });

        if (startDate is not { } start || endDate is not { } end)
        {
            return statistics.OrderBy(entry => entry.Key).Select(entry => entry.Value).ToList();
        }

        var firstMonth = new DateTime(start.Year, start.Month, 1);
        var monthCount = (end.Year - start.Year) * 12 + end.Month - start.Month + 1;
        return Enumerable.Range(0, Math.Max(0, monthCount))
            .Select(offset => firstMonth.AddMonths(offset))
            .Select(month => statistics.GetValueOrDefault((month.Year, month.Month))
                ?? new MonthlyStatisticsDto { Year = month.Year, Month = month.Month })
            .ToList();
    }

    private static List<CategoryStatisticsDto> BuildCategoryStatistics(List<GamblingTransaction> transactions)
    {
        return transactions
            .GroupBy(x => x.Category)
            .Select(group =>
            {
                var won = group.Where(x => x.Type == TransactionType.Win).Sum(x => x.Amount);
                var lost = group.Where(x => x.Type == TransactionType.Loss).Sum(x => x.Amount);
                return new CategoryStatisticsDto
                {
                    Category = group.Key,
                    TotalTransactions = group.Count(),
                    TotalWon = won,
                    TotalLost = lost,
                    NetResult = won - lost
                };
            })
            .OrderByDescending(x => x.TotalLost)
            .ToList();
    }
}