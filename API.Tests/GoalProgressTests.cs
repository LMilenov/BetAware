using API.Services;

using Xunit;

namespace API.Tests;

public sealed class GoalProgressTests
{
    [Theory]
    [InlineData("100", "0", null, "100.00", "0.00", null, null, "Active")]
    [InlineData("100", "100", "2028-01-30", "0.00", "100.00", "0.00", -1, "Completed")]
    [InlineData("100", "120.50", null, "0.00", "100.00", "0.00", null, "Completed")]
    [InlineData("150", "120", null, "30.00", "80.00", null, null, "Active")]
    [InlineData("99", "100", "2028-01-31", "0.00", "100.00", "0.00", 0, "Completed")]
    [InlineData("1000000", "999999.99", null, "0.01", "99.99", null, null, "Active")]
    [InlineData("1000000", "50000000", null, "0.00", "100.00", "0.00", null, "Completed")]
    [InlineData("500", "99.99", "2028-04-30", "400.01", "20.00", "133.34", 90, "Active")]
    [InlineData("500", "99.99", "2028-03-30", "400.01", "20.00", "400.01", 59, "Active")]
    [InlineData("500", "99.99", "2028-03-31", "400.01", "20.00", "200.01", 60, "Active")]
    [InlineData("500", "0", "2028-02-28", "500.00", "0.00", "500.00", 28, "Active")]
    [InlineData("500", "0", "2028-02-29", "500.00", "0.00", "500.00", 29, "Active")]
    [InlineData("100", "0", "2028-01-31", "100.00", "0.00", "100.00", 0, "Active")]
    [InlineData("100", "0", "2028-01-30", "100.00", "0.00", null, -1, "Overdue")]
    [InlineData("2", "0.01", null, "1.99", "0.50", null, null, "Active")]
    [InlineData("200", "0.01", null, "199.99", "0.01", null, null, "Active")]
    public void UsesExactMoneyAndCalendarAnchors(string target, string saved, string? due, string remaining, string percent,
        string? monthly, int? days, string status)
    {
        var invariant = System.Globalization.CultureInfo.InvariantCulture;
        var result = GoalProgress.Calculate(decimal.Parse(target, invariant), decimal.Parse(saved, invariant),
            due is null ? null : DateOnly.ParseExact(due, "yyyy-MM-dd", invariant), new DateOnly(2028, 1, 31));

        Assert.Equal(decimal.Parse(saved, invariant), result.Saved);
        Assert.Equal(remaining, GoalProgress.Money(result.Remaining));
        Assert.Equal(percent, GoalProgress.Money(result.Percent));
        Assert.Equal(monthly, result.RequiredMonthlySavings is { } amount ? GoalProgress.Money(amount) : null);
        Assert.Equal(days, result.DaysRemaining);
        Assert.Equal(status, result.Status);
    }

    [Fact]
    public void AnchorsNonLeapFebruaryIndependentlyFromMarch()
    {
        var result = GoalProgress.Calculate(100.01m, 0m, new DateOnly(2027, 3, 30), new DateOnly(2027, 1, 31));
        Assert.Equal(100.01m, result.RequiredMonthlySavings);
        Assert.Equal(58, result.DaysRemaining);
        Assert.Equal("1.01", GoalProgress.Money(1.005m));
    }
}
