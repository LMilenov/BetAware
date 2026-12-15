namespace API.DTOs.WhatIf;

public sealed record WhatIfHistoricalBaselineDto(
    string Currency, DateOnly AsOfDate, DateOnly StartDate, DateOnly EndDate, int MonthCount,
    long ValidTransactionCount, long InvalidInRangeCount, long UndatedCount,
    string? GrossLosses, string? Wins, string? MonthlyBaseline, string Status);
