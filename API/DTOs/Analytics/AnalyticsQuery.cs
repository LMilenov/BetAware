using System.ComponentModel.DataAnnotations;
using API.Services;

namespace API.DTOs.Analytics;

public sealed class AnalyticsQuery : IValidatableObject
{
    private const int MaximumMonths = 60;

    [DisplayFormat(ConvertEmptyStringToNull = false)]
    public string? StartDate { get; set; }

    [DisplayFormat(ConvertEmptyStringToNull = false)]
    public string? EndDate { get; set; }

    [DisplayFormat(ConvertEmptyStringToNull = false)]
    public string TimeZone { get; set; } = "UTC";

    internal AnalyticsSelection Selection { get; private set; } = null!;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        var hasStart = TransactionCalendar.TryParseDay(StartDate.AsSpan(), out var start);
        var hasEnd = TransactionCalendar.TryParseDay(EndDate.AsSpan(), out var end);
        if (!hasStart)
        {
            yield return new ValidationResult("Enter a supported start date in YYYY-MM-DD format.", [nameof(StartDate)]);
        }
        if (!hasEnd)
        {
            yield return new ValidationResult("Enter a supported end date in YYYY-MM-DD format.", [nameof(EndDate)]);
        }

        if (!hasStart || !hasEnd)
        {
            yield break;
        }

        if (!TimeZoneInfo.TryFindSystemTimeZoneById(TimeZone, out var zone) ||
            (!zone.HasIanaId && TimeZone != "UTC"))
        {
            yield return new ValidationResult("Enter a supported IANA time zone.", [nameof(TimeZone)]);
            yield break;
        }

        var clock = (TimeProvider)validationContext.GetService(typeof(TimeProvider))!;
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), zone).DateTime);
        if (start > end || end > today)
        {
            yield return new ValidationResult(
                "The end date must be on or after the start date and cannot be in the future.", [nameof(EndDate)]);
            yield break;
        }

        var months = (end.Year - start.Year) * 12 + end.Month - start.Month + 1;
        if (months > MaximumMonths)
        {
            yield return new ValidationResult("The date range can include at most 60 calendar months.", [nameof(EndDate)]);
            yield break;
        }

        var wholeMonths = start.Day == 1 && end.Day == DateTime.DaysInMonth(end.Year, end.Month);
        // Keep the entire comparison within the supported calendar, excluding DateOnly.MinValue.
        if (wholeMonths ? (start.Year - 1) * 12 + start.Month - 1 <= months
            : start.DayNumber <= end.DayNumber - start.DayNumber + 1)
        {
            yield return new ValidationResult("The start date is too early to calculate a comparison period.", [nameof(StartDate)]);
            yield break;
        }

        var previousStart = wholeMonths
            ? start.AddMonths(-months)
            : start.AddDays(-(end.DayNumber - start.DayNumber + 1));
        Selection = new AnalyticsSelection(
            new AnalyticsPeriod(start, end), new AnalyticsPeriod(previousStart, start.AddDays(-1)),
            wholeMonths ? "previousCalendarMonths" : "previousEqualDays");
    }
}

internal sealed record AnalyticsSelection(AnalyticsPeriod Period, AnalyticsPeriod Previous, string ComparisonMode);
