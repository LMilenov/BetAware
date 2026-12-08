namespace API.DTOs.Analytics;

public sealed record AnalyticsPeriod(DateOnly StartDate, DateOnly EndDate);

public sealed record AnalyticsTotals(
    string TotalWins, string TotalLosses, string NetResult,
    long TransactionCount, long WinCount, long LossCount);

public sealed record AnalyticsSummary(
    string TotalWins, string TotalLosses, string NetResult,
    long TransactionCount, long WinCount, long LossCount,
    string? LargestIndividualLoss, string? AverageMonthlyNetLoss, int FullMonthsUsedForAverage);

public sealed record AnalyticsMonth(
    int Year, int Month, DateOnly StartDate, DateOnly EndDate, bool IsPartial, AnalyticsTotals Totals);

public sealed record AnalyticsYear(
    int Year, DateOnly StartDate, DateOnly EndDate, bool IsPartial, AnalyticsTotals Totals);

public sealed record AnalyticsComparison(
    string Mode, AnalyticsPeriod Period, AnalyticsSummary Summary,
    string WinsDelta, string LossesDelta, string NetResultDelta,
    string? WinsChangePercent, string? LossesChangePercent);

public sealed record AnalyticsDataQuality(
    long UndatedTransactionCountAllTime, long ExcludedInvalidRecordCount,
    long ComparisonExcludedInvalidRecordCount);

public sealed record AnalyticsResponse(
    string Currency, AnalyticsPeriod Period, AnalyticsSummary Summary,
    IReadOnlyList<AnalyticsMonth> Monthly, IReadOnlyList<AnalyticsYear> Yearly,
    AnalyticsComparison Comparison, AnalyticsDataQuality DataQuality);
