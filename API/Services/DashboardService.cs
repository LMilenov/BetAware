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
        DateOnly? startDate = null,
        DateOnly? endDate = null,
        TransactionType? type = null,
        GamblingCategory? category = null,
        int years = 1)
    {
        var query = TransactionCalendar.ApplyRange(
            context.GamblingTransactions.Where(x => x.UserId == userId), startDate, endDate);

        if (type.HasValue)
        {
            query = query.Where(x => x.Type == type.Value);
        }

        if (category.HasValue)
        {
            query = query.Where(x => x.Category == category.Value);
        }

        var transactions = await ReadStatisticsRows(query).ToListAsync();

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
            UndatedTransactions = transactions.Count(x => TransactionCalendar.GetStoredDay(x.TransactionDate) is null),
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
        var start = new DateOnly(year, 1, 1);
        var end = new DateOnly(year, 12, 31);
        var query = TransactionCalendar.ApplyRange(
            context.GamblingTransactions.Where(x => x.UserId == userId), start, end);
        var transactions = await ReadStatisticsRows(query).ToListAsync();

        return BuildMonthlyStatistics(transactions, start, end);
    }


    public async Task<List<CategoryStatisticsDto>> GetCategoryStatisticsAsync(
        string userId,
        DateOnly? startDate = null,
        DateOnly? endDate = null)
    {
        var query = TransactionCalendar.ApplyRange(
            context.GamblingTransactions.Where(x => x.UserId == userId), startDate, endDate);
        var transactions = await ReadStatisticsRows(query).ToListAsync();

        return BuildCategoryStatistics(transactions);
    }

    private static IQueryable<StatisticsRow> ReadStatisticsRows(IQueryable<GamblingTransaction> query) =>
        query.Select(x => new StatisticsRow(x.TransactionDate, x.Amount, x.Type, x.Category));

    private sealed record StatisticsRow(
        DateTime TransactionDate, decimal Amount, TransactionType Type, GamblingCategory Category);

    private static List<MonthlyStatisticsDto> BuildMonthlyStatistics(
        List<StatisticsRow> transactions,
        DateOnly? startDate,
        DateOnly? endDate)
    {
        var statistics = transactions
            .Where(x => TransactionCalendar.GetStoredDay(x.TransactionDate) is not null)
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

        var firstMonth = new DateOnly(start.Year, start.Month, 1);
        var monthCount = (end.Year - start.Year) * 12 + end.Month - start.Month + 1;
        return Enumerable.Range(0, Math.Max(0, monthCount))
            .Select(offset => firstMonth.AddMonths(offset))
            .Select(month => statistics.GetValueOrDefault((month.Year, month.Month))
                ?? new MonthlyStatisticsDto { Year = month.Year, Month = month.Month })
            .ToList();
    }

    private static List<CategoryStatisticsDto> BuildCategoryStatistics(List<StatisticsRow> transactions)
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