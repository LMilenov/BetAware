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
    [InvestmentAllocationTests.PostgresFact]
    public async Task DashboardLimitsExplicitCalendarBucketsAndPreservesOpenEndedRequests()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "range-dashboard@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        foreach (var (start, end, count) in new[]
        {
            ("2025-01-31", "2025-03-01", 3), ("2025-01-01", "2025-06-30", 6),
            ("2025-01-01", "2025-12-31", 12), ("2025-01-31", "2026-12-01", 24),
            ("9998-01-31", "9999-12-30", 24), ("0001-01-02", "0001-01-02", 1)
        })
        {
            var json = await client.GetFromJsonAsync<JsonElement>($"/api/dashboard?startDate={start}&endDate={end}");
            Assert.Equal(count, json.GetProperty("monthlyStatistics").GetArrayLength());
        }
        foreach (var path in new[] { "/api/dashboard", "/api/dashboard/categories" })
        {
            foreach (var range in new[] { "startDate=2025-01-31&endDate=2027-01-01",
                         "startDate=0001-01-02&endDate=9999-12-30", "startDate=2026-02-01&endDate=2026-01-01" })
            {
                using var response = await client.GetAsync(path + "?" + range);
                Assert.Equal(System.Net.HttpStatusCode.BadRequest, response.StatusCode);
                var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
                Assert.True(problem.GetProperty("errors").TryGetProperty("EndDate", out _));
            }
            using var unbounded = await client.GetAsync(path);
            using var oneSided = await client.GetAsync(path + "?startDate=1900-01-01");
            Assert.True(unbounded.IsSuccessStatusCode);
            Assert.True(oneSided.IsSuccessStatusCode);
        }
    }
}
