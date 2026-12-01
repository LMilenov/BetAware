using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace API.Tests;

public class ReportingContractTests
{
    [InvestmentAllocationTests.PostgresFact]
    public async Task LegacyListReturnsAllRecordsWithEqualTimestampsAsAnArray()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "stable-list@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        foreach (var amount in new[] { 10, 20, 30 })
        {
            using var response = await client.PostAsJsonAsync("/api/transactions", new
            {
                amount, type = "Loss", category = "Casino", transactionDate = "2024-02-29"
            });
            response.EnsureSuccessStatusCode();
        }

        var rows = await client.GetFromJsonAsync<JsonElement>("/api/transactions");
        Assert.Equal(new[] { 10, 20, 30 }, rows.EnumerateArray().Select(x => x.GetProperty("amount").GetInt32()).Order());
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task EmptyAccountGetsZeroTotalsAndInclusiveBucketsAcrossYears()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "empty-dashboard@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        var empty = await client.GetFromJsonAsync<JsonElement>("/api/dashboard");
        Assert.Equal(0m, empty.GetProperty("totalLost").GetDecimal());
        Assert.Empty(empty.GetProperty("monthlyStatistics").EnumerateArray());

        var bounded = await client.GetFromJsonAsync<JsonElement>(
            "/api/dashboard?startDate=2023-12-31&endDate=2024-02-29");
        var months = bounded.GetProperty("monthlyStatistics").EnumerateArray().ToArray();
        Assert.Equal(new[] { (2023, 12), (2024, 1), (2024, 2) },
            months.Select(x => (x.GetProperty("year").GetInt32(), x.GetProperty("month").GetInt32())));
        Assert.All(months, x => Assert.Equal(0m, x.GetProperty("netResult").GetDecimal()));
    }
}
