using System.Data;
using System.Globalization;
using API.Data;
using API.DTOs.SmartInsights;
using API.Enums;
using Microsoft.EntityFrameworkCore;

namespace API.Services;

public sealed class SmartInsightsService(AppDbContext db, FinancialGoalsService goals,
    WhatIfHistoricalBaselineService baseline)
{
    internal async Task<SmartInsightsData> GetAsync(string owner, DateOnly today, CancellationToken ct)
    {
        var current = new DateOnly(today.Year, today.Month, 1);
        var first = current.AddMonths(-25);
        var start = first.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var end = today.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var win = (int)TransactionType.Win;
        var loss = (int)TransactionType.Loss;

        // Group inside PostgreSQL and transmit at most one row per calendar month.
        await using var snapshot = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var rows = await db.Database.SqlQuery<MonthRow>($"""
            SELECT to_char(day, 'YYYY-MM') AS "Month",
                   round(coalesce(sum(amount) FILTER (WHERE valid AND type = {loss}), 0), 2)::text AS "GrossLosses",
                   round(coalesce(sum(amount) FILTER (WHERE valid AND type = {win}), 0), 2)::text AS "Wins",
                   round(coalesce(sum(amount) FILTER (WHERE valid AND type = {loss}
                           AND extract(isodow FROM day) IN (6, 7)), 0), 2)::text AS "WeekendLosses",
                   count(*) FILTER (WHERE valid) AS "Transactions",
                   count(*) FILTER (WHERE valid AND type = {loss}) AS "Losses",
                   count(DISTINCT day) FILTER (WHERE valid) AS "Days",
                   count(DISTINCT day) FILTER (WHERE valid AND type = {loss}) AS "LossDays",
                   count(*) FILTER (WHERE NOT valid) AS "Excluded"
            FROM (
                SELECT ("TransactionDate" AT TIME ZONE 'UTC')::date AS day, "Amount" AS amount, "Type" AS type,
                       ("Type" IN ({win}, {loss}) AND "Amount" BETWEEN 0.01 AND 100000.00
                         AND "Amount" = trunc("Amount", 2)) AS valid
                FROM "GamblingTransactions"
                WHERE "UserId" = {owner} AND "TransactionDate" >= {start} AND "TransactionDate" < {end}
            ) AS scoped
            GROUP BY to_char(day, 'YYYY-MM')
            ORDER BY to_char(day, 'YYYY-MM') DESC
            """).ToListAsync(ct);
        var latest = await db.Database.SqlQuery<DateOnly?>($"""
            SELECT (max("TransactionDate") AT TIME ZONE 'UTC')::date AS "Value"
            FROM "GamblingTransactions"
            WHERE "UserId" = {owner} AND "TransactionDate" >= TIMESTAMPTZ '0001-01-02 00:00:00+00'
              AND "TransactionDate" < {end} AND "Type" IN ({win}, {loss})
              AND "Amount" BETWEEN 0.01 AND 100000.00 AND "Amount" = trunc("Amount", 2)
            """).SingleAsync(ct);
        var contributionMonths = await db.GoalContributions.AsNoTracking()
            .Where(entry => entry.Goal.UserId == owner && entry.DeletedAtUtc == null &&
                entry.ContributionDate >= first && entry.ContributionDate < current)
            .GroupBy(entry => new { entry.ContributionDate!.Value.Year, entry.ContributionDate.Value.Month })
            .Select(entries => new { entries.Key.Year, entries.Key.Month, Amount = entries.Sum(x => x.Amount) ?? 0m,
                Goals = entries.Select(x => x.GoalId).Distinct().Count() })
            .ToListAsync(ct);
        var summary = await goals.SummaryAsync(owner, today, ct);
        var historical = await baseline.GetAsync(owner, today, ct);
        await snapshot.CommitAsync(ct);

        var currentKey = Key(current);
        var featured = summary.FeaturedGoal;
        return new(ApplicationCurrency.Code, today, latest, rows.FirstOrDefault(row => row.Month == currentKey)?.Excluded ?? 0,
            rows.Where(row => row.Month != currentKey).Select(row => new InsightActivity(row.Month, row.GrossLosses,
                row.Wins, row.WeekendLosses, row.Transactions, row.Losses, row.Days, row.LossDays, row.Excluded)).ToArray(),
            contributionMonths.OrderByDescending(row => row.Year).ThenByDescending(row => row.Month)
                .Select(row => new InsightContributions(Key(new DateOnly(row.Year, row.Month, 1)),
                    row.Amount.ToString("F2", CultureInfo.InvariantCulture), row.Goals)).ToArray(),
            featured is null ? null : new InsightGoal(featured.Id, featured.Name, featured.TargetAmount,
                featured.SavedAmount, featured.RemainingAmount, featured.ProgressPercent, featured.Status),
            summary.CompletedCount, historical);
    }

    private static string Key(DateOnly day) => day.ToString("yyyy-MM", CultureInfo.InvariantCulture);

    private sealed class MonthRow
    {
        public string Month { get; set; } = "";
        public string GrossLosses { get; set; } = "";
        public string Wins { get; set; } = "";
        public string WeekendLosses { get; set; } = "";
        public long Transactions { get; set; }
        public long Losses { get; set; }
        public long Days { get; set; }
        public long LossDays { get; set; }
        public long Excluded { get; set; }
    }
}
