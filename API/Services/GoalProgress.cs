using System.Globalization;

namespace API.Services;

internal readonly record struct GoalProgress(decimal Saved, decimal Remaining, decimal Percent,
    decimal? RequiredMonthlySavings, int? DaysRemaining, string Status)
{
    internal static GoalProgress Calculate(decimal target, decimal saved, DateOnly? targetDate, DateOnly today)
    {
        var days = targetDate?.DayNumber - today.DayNumber;
        if (saved >= target)
            return new(saved, 0m, 100m, 0m, days, "Completed");

        var remaining = target - saved;
        var percent = Math.Min(99.99m, decimal.Round(saved * 100m / target, 2, MidpointRounding.AwayFromZero));
        if (days < 0)
            return new(saved, remaining, percent, null, days, "Overdue");
        if (targetDate is not { } due)
            return new(saved, remaining, percent, null, null, "Active");

        var months = (due.Year - today.Year) * 12 + due.Month - today.Month;
        if (today.AddMonths(months) > due)
            months--;
        var required = decimal.Ceiling(remaining * 100m / Math.Max(1, months)) / 100m;
        return new(saved, remaining, percent, required, days, "Active");
    }

    internal static string Money(decimal amount) =>
        decimal.Round(amount, 2, MidpointRounding.AwayFromZero).ToString("F2", CultureInfo.InvariantCulture);
}
