using API.Services;
using Xunit;

namespace API.Tests;

public class TransactionCalendarTests
{
    [Theory]
    [InlineData("2024-02-29", true)]
    [InlineData("1900-02-29", false)]
    [InlineData("2000-02-29", true)]
    [InlineData("2024-2-29", false)]
    [InlineData("0001-01-01", false)]
    [InlineData("9999-12-30", true)]
    [InlineData("9999-12-31", false)]
    public void ParsesOnlySupportedCalendarDays(string input, bool supported)
    {
        Assert.Equal(supported, TransactionCalendar.TryParseDay(input, out var day));
        if (supported)
        {
            var stored = TransactionCalendar.ToStoredTimestamp(day);
            Assert.Equal(DateTimeKind.Utc, stored.Kind);
            Assert.Equal(day, TransactionCalendar.GetStoredDay(stored));
        }
    }
}
