using System.Globalization;
using API.Entities;

namespace API.Services;

internal static class TransactionCalendar
{
    public static bool TryParseDay(ReadOnlySpan<char> text, out DateOnly day) =>
        DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out day)
        && day != DateOnly.MinValue && day != DateOnly.MaxValue;

    public static DateTime ToStoredTimestamp(DateOnly day) =>
        day.ToDateTime(new TimeOnly(12, 0), DateTimeKind.Utc);

    public static DateOnly? GetStoredDay(DateTime timestamp) =>
        timestamp == DateTime.MinValue || timestamp == DateTime.MaxValue
            ? null
            : DateOnly.FromDateTime(timestamp);

    public static IQueryable<GamblingTransaction> ApplyRange(
        IQueryable<GamblingTransaction> query, DateOnly? start, DateOnly? end)
    {
        if (start is null && end is null)
        {
            return query;
        }

        var first = start?.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc) ?? DateTime.MinValue;
        var afterLast = end?.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc) ?? DateTime.MaxValue;

        // The unbounded side uses a strict comparison so legacy infinity values are excluded.
        return start.HasValue
            ? query.Where(transaction => transaction.TransactionDate >= first && transaction.TransactionDate < afterLast)
            : query.Where(transaction => transaction.TransactionDate > first && transaction.TransactionDate < afterLast);
    }
}
