using API.Data;
using API.DTOs.WhatIf;
using API.Enums;
using Microsoft.EntityFrameworkCore;

namespace API.Services;

public sealed class WhatIfHistoricalBaselineService(AppDbContext context)
{
    private const int MonthCount = 12;
    private const int MaximumMonthlyCents = 10_000_000;

    public async Task<WhatIfHistoricalBaselineDto> GetAsync(string owner, DateOnly today, CancellationToken ct)
    {
        var afterLast = new DateOnly(today.Year, today.Month, 1);
        var first = afterLast.AddMonths(-MonthCount);
        var fromUtc = first.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var toUtc = afterLast.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var win = (int)TransactionType.Win;
        var loss = (int)TransactionType.Loss;

        // Match Analytics' legacy date and amount rules. Keep numeric sums and rounding in PostgreSQL.
        // Net cents are integral. Add half the 12-month divisor before truncating to round ties up.
        var row = await context.Database.SqlQuery<BaselineRow>($"""
            SELECT "ValidCount", "InvalidCount", "UndatedCount",
                   CASE WHEN "ValidCount" > 0 THEN round("Losses", 2)::text END AS "GrossLosses",
                   CASE WHEN "ValidCount" > 0 THEN round("Wins", 2)::text END AS "Wins",
                   CASE WHEN "ValidCount" > 0 AND "MonthlyCents" <= {MaximumMonthlyCents}
                        THEN round("MonthlyCents" * 0.01, 2)::text END AS "MonthlyBaseline",
                   "MonthlyCents" > {MaximumMonthlyCents} AS "AboveLimit"
            FROM (
                SELECT totals.*, div(greatest(0, "Losses" - "Wins") * 100 + {MonthCount / 2}, {MonthCount}) AS "MonthlyCents",
                       (SELECT COUNT(*) FROM "GamblingTransactions" t
                        WHERE t."UserId" = {owner}
                          AND (t."TransactionDate" < TIMESTAMPTZ '0001-01-02 00:00:00+00'
                               OR t."TransactionDate" >= TIMESTAMPTZ '9999-12-31 00:00:00+00')) AS "UndatedCount"
                FROM (
                    SELECT COUNT(*) FILTER (WHERE "Valid") AS "ValidCount",
                           COUNT(*) FILTER (WHERE NOT "Valid") AS "InvalidCount",
                           COALESCE(SUM("Amount") FILTER (WHERE "Valid" AND "Type" = {loss}), 0) AS "Losses",
                           COALESCE(SUM("Amount") FILTER (WHERE "Valid" AND "Type" = {win}), 0) AS "Wins"
                    FROM (
                        SELECT "Amount", "Type",
                               ("Type" IN ({win}, {loss}) AND "Amount" BETWEEN 0.01 AND 100000.00
                                AND "Amount" = trunc("Amount", 2)) AS "Valid"
                        FROM "GamblingTransactions"
                        WHERE "UserId" = {owner} AND "TransactionDate" >= {fromUtc} AND "TransactionDate" < {toUtc}
                    ) activity
                ) totals
            ) baseline
            """).SingleAsync(ct);

        var status = row.ValidCount == 0
            ? (row.InvalidCount == 0 && row.UndatedCount == 0 ? "NoHistory" : "Unavailable")
            : (row.AboveLimit ? "AboveLimit" : "Available");
        return new WhatIfHistoricalBaselineDto(ApplicationCurrency.Code, today, first, afterLast.AddDays(-1), MonthCount,
            row.ValidCount, row.InvalidCount, row.UndatedCount, row.GrossLosses, row.Wins, row.MonthlyBaseline, status);
    }

    private sealed class BaselineRow
    {
        public long ValidCount { get; set; }
        public long InvalidCount { get; set; }
        public long UndatedCount { get; set; }
        public string? GrossLosses { get; set; }
        public string? Wins { get; set; }
        public string? MonthlyBaseline { get; set; }
        public bool AboveLimit { get; set; }
    }
}
