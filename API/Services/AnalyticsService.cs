using System.Globalization;
using API.Data;
using API.DTOs.Analytics;
using API.Enums;
using API.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace API.Services;

public sealed class AnalyticsService(AppDbContext context) : IAnalyticsService
{
    public async Task<AnalyticsResponse> GetAsync(
        string userId, AnalyticsQuery query, CancellationToken cancellationToken)
    {
        var selection = query.Selection;
        var rows = await ReadMonthlyAggregates(userId, selection).ToListAsync(cancellationToken);
        var current = BuildMonths(selection.Period, rows.Where(row => row.Period == 1));
        var previous = BuildMonths(selection.Previous, rows.Where(row => row.Period == 0));
        var currentTotals = Combine(current.Select(month => month.Totals));
        var previousTotals = Combine(previous.Select(month => month.Totals));

        var comparison = new AnalyticsComparison(
            selection.ComparisonMode, selection.Previous, Summary(previous, previousTotals),
            Money(currentTotals.Wins - previousTotals.Wins),
            Money(currentTotals.Losses - previousTotals.Losses),
            Money(currentTotals.Net - previousTotals.Net),
            ChangePercent(currentTotals.Wins, previousTotals.Wins, currentTotals.Count, previousTotals.Count),
            ChangePercent(currentTotals.Losses, previousTotals.Losses, currentTotals.Count, previousTotals.Count));

        return new AnalyticsResponse(
            ApplicationCurrency.Code, selection.Period, Summary(current, currentTotals),
            current.Select(month => new AnalyticsMonth(
                month.Start.Year, month.Start.Month, month.Start, month.End, month.IsPartial, Present(month.Totals)))
                .ToArray(),
            current.GroupBy(month => month.Start.Year).Select(year =>
            {
                var start = year.First().Start;
                var end = year.Last().End;
                return new AnalyticsYear(year.Key, start, end,
                    start.Month != 1 || start.Day != 1 || end.Month != 12 || end.Day != 31,
                    Present(Combine(year.Select(month => month.Totals))));
            }).ToArray(),
            comparison, new AnalyticsDataQuality(
                rows.Single(row => row.Period == -1).ExcludedCount,
                currentTotals.ExcludedCount, previousTotals.ExcludedCount));
    }

    private IQueryable<AnalyticsAggregateRow> ReadMonthlyAggregates(string userId, AnalyticsSelection selection)
    {
        var first = selection.Previous.StartDate.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var split = selection.Period.StartDate.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var afterLast = selection.Period.EndDate.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var win = (int)TransactionType.Win;
        var loss = (int)TransactionType.Loss;

        // Both periods and the undated count use one PostgreSQL statement and one snapshot.
        // UTC bucketing must not depend on the PostgreSQL session TimeZone.
        return context.Database.SqlQuery<AnalyticsAggregateRow>($"""
            SELECT "Period", "Year", "Month",
                   COALESCE(SUM("Amount") FILTER (WHERE "Valid" AND "Type" = {win}), 0) AS "Wins",
                   COALESCE(SUM("Amount") FILTER (WHERE "Valid" AND "Type" = {loss}), 0) AS "Losses",
                   COUNT(*) FILTER (WHERE "Valid" AND "Type" = {win}) AS "WinCount",
                   COUNT(*) FILTER (WHERE "Valid" AND "Type" = {loss}) AS "LossCount",
                   MAX("Amount") FILTER (WHERE "Valid" AND "Type" = {loss}) AS "LargestLoss",
                   COUNT(*) FILTER (WHERE NOT "Valid") AS "ExcludedCount"
            FROM (
                SELECT CASE WHEN "TransactionDate" >= {split} THEN 1 ELSE 0 END AS "Period",
                       EXTRACT(YEAR FROM "TransactionDate" AT TIME ZONE 'UTC')::integer AS "Year",
                       EXTRACT(MONTH FROM "TransactionDate" AT TIME ZONE 'UTC')::integer AS "Month",
                       "Amount", "Type",
                       ("Type" IN ({win}, {loss}) AND "Amount" BETWEEN 0.01 AND 100000.00
                         AND "Amount" = trunc("Amount", 2)) AS "Valid"
                FROM "GamblingTransactions"
                WHERE "UserId" = {userId} AND "TransactionDate" >= {first} AND "TransactionDate" < {afterLast}
            ) AS scoped
            GROUP BY "Period", "Year", "Month"
            UNION ALL
            SELECT -1, 0, 0, 0::numeric, 0::numeric, 0::bigint, 0::bigint, NULL::numeric, COUNT(*)
            FROM "GamblingTransactions"
            WHERE "UserId" = {userId}
              AND ("TransactionDate" < TIMESTAMPTZ '0001-01-02 00:00:00+00'
                   OR "TransactionDate" >= TIMESTAMPTZ '9999-12-31 00:00:00+00')
            """);
    }

    private static Month[] BuildMonths(AnalyticsPeriod period, IEnumerable<AnalyticsAggregateRow> rows)
    {
        var byMonth = rows.ToDictionary(row => (row.Year, row.Month));
        var first = new DateOnly(period.StartDate.Year, period.StartDate.Month, 1);
        var last = new DateOnly(period.EndDate.Year, period.EndDate.Month, 1);
        var count = (last.Year - first.Year) * 12 + last.Month - first.Month + 1;
        return Enumerable.Range(0, count).Select(offset =>
        {
            var month = first.AddMonths(offset);
            var lastDay = new DateOnly(month.Year, month.Month, DateTime.DaysInMonth(month.Year, month.Month));
            var start = month < period.StartDate ? period.StartDate : month;
            var end = lastDay > period.EndDate ? period.EndDate : lastDay;
            var row = byMonth.GetValueOrDefault((month.Year, month.Month));
            var totals = row is null ? default : new Totals(
                row.Wins, row.Losses, row.WinCount, row.LossCount, row.LargestLoss, row.ExcludedCount);
            return new Month(start, end, start != month || end != lastDay, totals);
        }).ToArray();
    }

    private static AnalyticsSummary Summary(Month[] months, Totals totals)
    {
        var fullMonths = months.Where(month => !month.IsPartial).ToArray();
        var full = Combine(fullMonths.Select(month => month.Totals));
        return new AnalyticsSummary(
            Money(totals.Wins), Money(totals.Losses), Money(totals.Net),
            totals.Count, totals.WinCount, totals.LossCount,
            totals.LargestLoss is { } largest ? Money(largest) : null,
            full.Count == 0 ? null : Money(Math.Max(0, -full.Net / fullMonths.Length)),
            fullMonths.Length);
    }

    private static AnalyticsTotals Present(Totals totals) => new(
        Money(totals.Wins), Money(totals.Losses), Money(totals.Net),
        totals.Count, totals.WinCount, totals.LossCount);

    private static Totals Combine(IEnumerable<Totals> values) => values.Aggregate(
        default(Totals), (total, value) => new Totals(
            total.Wins + value.Wins, total.Losses + value.Losses,
            total.WinCount + value.WinCount, total.LossCount + value.LossCount,
            total.LargestLoss.GetValueOrDefault() >= value.LargestLoss.GetValueOrDefault()
                ? total.LargestLoss : value.LargestLoss,
            total.ExcludedCount + value.ExcludedCount));

    private static string? ChangePercent(decimal current, decimal previous, long currentCount, long previousCount) =>
        previous <= 0 || currentCount == 0 || previousCount == 0
            ? null
            : Money((current - previous) * 100 / previous);

    private static string Money(decimal amount) =>
        decimal.Round(amount, 2, MidpointRounding.AwayFromZero).ToString("F2", CultureInfo.InvariantCulture);

    private sealed record Month(DateOnly Start, DateOnly End, bool IsPartial, Totals Totals);

    private readonly record struct Totals(
        decimal Wins, decimal Losses, long WinCount, long LossCount, decimal? LargestLoss, long ExcludedCount)
    {
        public decimal Net => Wins - Losses;
        public long Count => WinCount + LossCount;
    }

    private sealed class AnalyticsAggregateRow
    {
        public int Period { get; set; }
        public int Year { get; set; }
        public int Month { get; set; }
        public decimal Wins { get; set; }
        public decimal Losses { get; set; }
        public long WinCount { get; set; }
        public long LossCount { get; set; }
        public decimal? LargestLoss { get; set; }
        public long ExcludedCount { get; set; }
    }
}
