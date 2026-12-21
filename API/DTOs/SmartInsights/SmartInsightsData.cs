using API.DTOs.WhatIf;

namespace API.DTOs.SmartInsights;

public sealed record InsightActivity(string Month, string GrossLosses, string Wins, string WeekendLosses,
    long Transactions, long Losses, long Days, long LossDays, long Excluded);
public sealed record InsightContributions(string Month, string Amount, int Goals);
public sealed record InsightGoal(Guid Id, string Name, string TargetAmount, string SavedAmount,
    string RemainingAmount, string ProgressPercent, string Status);
public sealed record SmartInsightsData(string Currency, DateOnly AsOfDate, DateOnly? LatestRecordedDay,
    long CurrentMonthExcluded, IReadOnlyList<InsightActivity> Activity,
    IReadOnlyList<InsightContributions> Contributions, InsightGoal? FeaturedGoal, int CompletedGoals,
    WhatIfHistoricalBaselineDto Baseline);
