using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using API.Data;
using API.DTOs.Analytics;
using API.DTOs.Dashboard;
using API.Entities;
using API.Enums;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace API.Tests;

public class AnalyticsTests
{
    private static readonly DateTimeOffset TestNow = new(2026, 12, 8, 12, 0, 0, TimeSpan.Zero);

    [InvestmentAllocationTests.PostgresFact]
    public async Task WholeMonthsFillGapsAndMatchDashboardWithExactFinancialValues()
    {
        await using var app = await StartAsync();
        var user = await CreateUserAsync(app, "whole");
        await InsertAsync(app, user,
            (At(2023, 10, 1), TransactionType.Loss, 100m),
            (At(2023, 11, 30, 23), TransactionType.Win, 10m),
            (At(2023, 12, 1), TransactionType.Win, 40m),
            (At(2023, 12, 31, 23), TransactionType.Loss, 65.01m),
            (At(2024, 2, 29, 23), TransactionType.Loss, 35m),
            (At(2024, 3, 1), TransactionType.Loss, 999m));
        using var client = await TransactionValidationTests.SignInAsync(app, user);

        const string query = "startDate=2023-12-01&endDate=2024-02-29";
        using var response = await client.GetAsync("/api/analytics?" + query);
        response.EnsureSuccessStatusCode();
        Assert.True(response.Headers.CacheControl?.NoStore);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        var report = json.Deserialize<AnalyticsResponse>(JsonSerializerOptions.Web)!;
        Assert.Equal("EUR", report.Currency);
        Assert.Equal(new("40.00", "100.01", "-60.01", 3, 1, 2, "65.01", "20.00", 3), report.Summary);
        Assert.Collection(report.Monthly,
            m => Assert.Equal((2023, 12, false, "40.00", "65.01", "-25.01", 2L),
                (m.Year, m.Month, m.IsPartial, m.Totals.TotalWins, m.Totals.TotalLosses, m.Totals.NetResult, m.Totals.TransactionCount)),
            m => Assert.Equal((2024, 1, false, "0.00", 0L), (m.Year, m.Month, m.IsPartial, m.Totals.NetResult, m.Totals.TransactionCount)),
            m => Assert.Equal((2024, 2, Day(2024, 2, 29), false, "-35.00"), (m.Year, m.Month, m.EndDate, m.IsPartial, m.Totals.NetResult)));
        Assert.Equal(new[] { (2023, true, "-25.01"), (2024, true, "-35.00") },
            report.Yearly.Select(y => (y.Year, y.IsPartial, y.Totals.NetResult)));
        Assert.Equal(new(Day(2023, 9, 1), Day(2023, 11, 30)), report.Comparison.Period);
        Assert.Equal("previousCalendarMonths", report.Comparison.Mode);
        Assert.Equal(new("10.00", "100.00", "-90.00", 2, 1, 1, "100.00", "30.00", 3), report.Comparison.Summary);
        Assert.Equal(("30.00", "0.01", "29.99", "300.00", "0.01"),
            (report.Comparison.WinsDelta, report.Comparison.LossesDelta, report.Comparison.NetResultDelta,
             report.Comparison.WinsChangePercent, report.Comparison.LossesChangePercent));
        Assert.Equal(JsonValueKind.String, json.GetProperty("summary").GetProperty("totalLosses").ValueKind);
        Assert.Equal(JsonValueKind.Number, json.GetProperty("summary").GetProperty("transactionCount").ValueKind);
        Assert.False(json.GetProperty("comparison").TryGetProperty("netResultChangePercent", out _));
        Assert.DoesNotContain("private test note", json.GetRawText());
        Assert.DoesNotContain(user.Id, json.GetRawText());

        var dashboardJson = new JsonSerializerOptions(JsonSerializerOptions.Web);
        dashboardJson.Converters.Add(new JsonStringEnumConverter());
        var dashboard = await client.GetFromJsonAsync<DashboardDto>("/api/dashboard?" + query, dashboardJson);
        Assert.NotNull(dashboard);
        Assert.Equal((40m, 100.01m, -60.01m, 3, 1, 2, 65.01m),
            (dashboard.TotalWon, dashboard.TotalLost, dashboard.NetResult, dashboard.TotalTransactions,
             dashboard.WinCount, dashboard.LossCount, dashboard.BiggestLoss));
        Assert.Equal(new[] { (2023, 12, -25.01m), (2024, 1, 0m), (2024, 2, -35m) },
            dashboard.MonthlyStatistics.Select(m => (m.Year, m.Month, m.NetResult)));
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task PartialPeriodsCompareEqualDaysAndOnlyFullMonthsEnterAverage()
    {
        await using var app = await StartAsync();
        var user = await CreateUserAsync(app, "partial");
        await InsertAsync(app, user,
            (At(2024, 1, 28), TransactionType.Loss, 6m),
            (At(2024, 1, 29), TransactionType.Loss, 5m),
            (At(2024, 1, 30, 23), TransactionType.Loss, 10m),
            (At(2024, 1, 31), TransactionType.Win, 20m),
            (At(2024, 2, 1), TransactionType.Loss, 4m),
            (At(2024, 4, 1), TransactionType.Loss, 99m));
        using var client = await TransactionValidationTests.SignInAsync(app, user);

        var partial = await ReadAsync(client, "2024-01-31", "2024-02-01");
        Assert.Equal(new("20.00", "4.00", "16.00", 2, 1, 1, "4.00", null, 0), partial.Summary);
        Assert.Equal("previousEqualDays", partial.Comparison.Mode);
        Assert.Equal(new(Day(2024, 1, 29), Day(2024, 1, 30)), partial.Comparison.Period);
        Assert.Equal(("31.00", "-73.33", (string?)null),
            (partial.Comparison.NetResultDelta, partial.Comparison.LossesChangePercent, partial.Comparison.WinsChangePercent));
        Assert.Equal(new[] { (Day(2024, 1, 31), Day(2024, 1, 31), true), (Day(2024, 2, 1), Day(2024, 2, 1), true) },
            partial.Monthly.Select(m => (m.StartDate, m.EndDate, m.IsPartial)));

        var mixed = await ReadAsync(client, "2024-01-31", "2024-04-01");
        // February is the only full month with records. March stays in the denominator.
        Assert.Equal(new("20.00", "103.00", "-83.00", 3, 1, 2, "99.00", "2.00", 2), mixed.Summary);
        var mixedYear = Assert.Single(mixed.Yearly);
        Assert.Equal((Day(2024, 1, 31), Day(2024, 4, 1), true, "-83.00"),
            (mixedYear.StartDate, mixedYear.EndDate, mixedYear.IsPartial, mixedYear.Totals.NetResult));

        var fullYear = await ReadAsync(client, "2024-01-01", "2024-12-31");
        Assert.False(Assert.Single(fullYear.Yearly).IsPartial);
        Assert.Equal(new(Day(2023, 1, 1), Day(2023, 12, 31)), fullYear.Comparison.Period);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task EmptyWinsOnlyLossesOnlyAndEqualTotalsHaveExplicitNullAndZeroSemantics()
    {
        await using var app = await StartAsync();
        var user = await CreateUserAsync(app, "states");
        await InsertAsync(app, user,
            (At(2024, 2, 29), TransactionType.Loss, 0.01m),
            (At(2024, 5, 1), TransactionType.Win, 4.35m),
            (At(2024, 6, 1), TransactionType.Loss, 7m),
            (At(2024, 6, 2), TransactionType.Win, 7m));
        using var client = await TransactionValidationTests.SignInAsync(app, user);

        var empty = await ReadAsync(client, "2023-12-31", "2024-01-01");
        Assert.Equal(new("0.00", "0.00", "0.00", 0, 0, 0, null, null, 0), empty.Summary);
        Assert.All(empty.Monthly, m => Assert.Equal(0, m.Totals.TransactionCount));
        var emptyFullMonth = await ReadAsync(client, "2024-04-01", "2024-04-30");
        Assert.Equal(1, emptyFullMonth.Summary.FullMonthsUsedForAverage);
        Assert.Null(emptyFullMonth.Summary.AverageMonthlyNetLoss);
        var losses = await ReadAsync(client, "2024-02-01", "2024-03-31");
        Assert.Equal(new("0.00", "0.01", "-0.01", 1, 0, 1, "0.01", "0.01", 2), losses.Summary);
        Assert.Equal(0, losses.Comparison.Summary.TransactionCount);
        Assert.Null(losses.Comparison.LossesChangePercent);
        Assert.Equal("0.01", losses.Comparison.LossesDelta);
        var wins = await ReadAsync(client, "2024-05-01", "2024-05-31");
        Assert.Equal(new("4.35", "0.00", "4.35", 1, 1, 0, null, "0.00", 1), wins.Summary);
        var equal = await ReadAsync(client, "2024-06-01", "2024-06-30");
        Assert.Equal(new("7.00", "7.00", "0.00", 2, 1, 1, "7.00", "0.00", 1), equal.Summary);
        Assert.Null(equal.Comparison.LossesChangePercent);
        Assert.Equal("7.00", equal.Comparison.LossesDelta);
        var emptyCurrent = await ReadAsync(client, "2024-07-01", "2024-07-31");
        Assert.Equal("-7.00", emptyCurrent.Comparison.LossesDelta);
        Assert.Null(emptyCurrent.Comparison.LossesChangePercent);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task RangesUseLocalTodayButGroupUtcDaysAndRejectInvalidInput()
    {
        await using var app = await StartAsync(new DateTimeOffset(2026, 3, 29, 21, 30, 0, TimeSpan.Zero));
        var user = await CreateUserAsync(app, "calendar");
        await InsertAsync(app, user,
            (At(2024, 2, 29, 23), TransactionType.Loss, 1m),
            (At(2024, 3, 1), TransactionType.Loss, 2m));
        using var client = await TransactionValidationTests.SignInAsync(app, user);

        var maximum = await ReadAsync(client, "2021-04-01", "2026-03-30", "Europe%2FSofia");
        Assert.Equal(60, maximum.Monthly.Count);
        Assert.Equal("1.00", maximum.Monthly.Single(m => m.Year == 2024 && m.Month == 2).Totals.TotalLosses);
        Assert.Equal("2.00", maximum.Monthly.Single(m => m.Year == 2024 && m.Month == 3).Totals.TotalLosses);
        Assert.True(maximum.Monthly.Last().IsPartial);
        var leap = await ReadAsync(client, "2024-02-29", "2024-02-29", "America%2FNew_York");
        Assert.Equal("1.00", leap.Summary.TotalLosses);
        Assert.Equal(new(Day(2024, 2, 28), Day(2024, 2, 28)), leap.Comparison.Period);

        foreach (var query in new[]
        {
            "", "startDate=2024-01-01", "endDate=2024-01-01", "startDate=&endDate=2024-01-01",
            "startDate=2024-01-01T00:00:00Z&endDate=2024-01-01",
            "startDate=2025-02-29&endDate=2025-03-01", "startDate=2024-02-03&endDate=2024-02-02",
            "startDate=2021-03-31&endDate=2026-03-29", "startDate=2021-04-01&endDate=2026-03-31&timeZone=Pacific%2FKiritimati", "startDate=2026-03-29&endDate=2026-03-30&timeZone=UTC",
            "startDate=2024-01-01&endDate=2024-01-01&timeZone=", "startDate=2024-01-01&endDate=2024-01-01&timeZone=Invalid%2FZone",
            "startDate=0001-01-02&endDate=0001-01-02", "startDate=0001-02-01&endDate=0001-02-28",
            "startDate=9999-12-31&endDate=9999-12-31"
        })
        {
            using var invalid = await client.GetAsync("/api/analytics?" + query);
            Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
            Assert.Equal("application/problem+json", invalid.Content.Headers.ContentType?.MediaType);
            Assert.True((await invalid.Content.ReadFromJsonAsync<JsonElement>()).TryGetProperty("errors", out _));
        }
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task HistoricalWarningsAndBothPeriodsAreIsolatedAndRevokedSessionsAreRejected()
    {
        await using var app = await StartAsync();
        var owner = await CreateUserAsync(app, "owner");
        var other = await CreateUserAsync(app, "other");
        await InsertAsync(app, owner,
            (DateTime.MinValue, TransactionType.Loss, 45m),
            (DateTime.MaxValue, TransactionType.Win, 1m),
            (At(2024, 1, 15), TransactionType.Loss, -1m),
            (At(2024, 2, 1), TransactionType.Loss, 0m),
            (At(2024, 2, 2), TransactionType.Loss, 0.001m),
            (At(2024, 2, 3), (TransactionType)99, 50m),
            (At(2024, 2, 4), TransactionType.Win, 100000.01m),
            (At(2024, 2, 5), TransactionType.Loss, 5m));
        await InsertAsync(app, other,
            (DateTime.MinValue, TransactionType.Loss, 500m),
            (At(2024, 1, 1), TransactionType.Loss, 999m),
            (At(2024, 2, 1), TransactionType.Win, 888m));
        using var ownerClient = await TransactionValidationTests.SignInAsync(app, owner);
        using var otherClient = await TransactionValidationTests.SignInAsync(app, other);
        const string query = "/api/analytics?startDate=2024-02-01&endDate=2024-02-29";
        var report = await ownerClient.GetFromJsonAsync<AnalyticsResponse>(query + "&userId=" + Uri.EscapeDataString(other.Id));
        Assert.NotNull(report);
        Assert.Equal(new("0.00", "5.00", "-5.00", 1, 0, 1, "5.00", "5.00", 1), report.Summary);
        Assert.Equal("0.00", report.Comparison.Summary.TotalLosses);
        Assert.Null(report.Comparison.LossesChangePercent);
        Assert.Equal(new(2, 4, 1), report.DataQuality);
        var otherReport = await otherClient.GetFromJsonAsync<AnalyticsResponse>(query);
        Assert.NotNull(otherReport);
        Assert.Equal(new(1, 0, 0), otherReport.DataQuality);
        Assert.Equal("888.00", otherReport.Summary.TotalWins);
        Assert.Equal("999.00", otherReport.Comparison.Summary.TotalLosses);

        using var anonymous = app.GetTestClient();
        using var unauthorized = await anonymous.GetAsync(query);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);
        await using var scope = app.Services.CreateAsyncScope();
        var manager = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        var storedOwner = await manager.FindByIdAsync(owner.Id);
        Assert.True((await manager.UpdateSecurityStampAsync(storedOwner!)).Succeeded);
        using var revoked = await ownerClient.GetAsync(query);
        Assert.Equal(HttpStatusCode.Unauthorized, revoked.StatusCode);
        using var stillCurrent = await otherClient.GetAsync(query);
        Assert.Equal(HttpStatusCode.OK, stillCurrent.StatusCode);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(8, await db.GamblingTransactions.CountAsync(t => t.UserId == owner.Id));
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task OutOfRangePostgresNumericValuesNeverReachDecimalMaterialization()
    {
        await using var app = await StartAsync();
        var user = await CreateUserAsync(app, "numeric");
        await InsertAsync(app, user, (At(2024, 2, 1), TransactionType.Loss, 100000m));
        await using var scope = app.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await database.Database.ExecuteSqlAsync($"""
            INSERT INTO "GamblingTransactions" ("UserId", "TransactionDate", "CreatedAt", "Type", "Category", "Amount")
            SELECT {user.Id}, TIMESTAMPTZ '2024-02-01 00:00:00+00', TIMESTAMPTZ '2024-02-01 00:00:00+00',
                   {(int)TransactionType.Loss}, {(int)GamblingCategory.Casino}, legacy.amount
            FROM (VALUES ('NaN'::numeric), ('Infinity'::numeric), (1e1000::numeric)) AS legacy(amount)
            """);
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        var report = await ReadAsync(client, "2024-02-01", "2024-02-29");
        Assert.Equal("100000.00", report.Summary.TotalLosses);
        Assert.Equal("100000.00", report.Summary.LargestIndividualLoss);
        Assert.Equal(1, report.Summary.TransactionCount);
        Assert.Equal(new(0, 3, 0), report.DataQuality);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task AnalyticsRejectsInvalidCredentialsAndBoundsUntrustedInputAndOrigins()
    {
        await using var app = await StartAsync();
        var user = await CreateUserAsync(app, "boundary");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        const string endpoint = "/api/analytics?startDate=2024-02-01&endDate=2024-02-29";

        foreach (var token in new[] { "invalid-token", JwtExpirationTests.CreateToken(app.Configuration, "expired", user) })
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, endpoint);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            using var forbidden = await client.SendAsync(request);
            Assert.Equal(HttpStatusCode.Unauthorized, forbidden.StatusCode);
            Assert.Null(Assert.Single(forbidden.Headers.WwwAuthenticate).Parameter);
        }

        foreach (var value in new[] { new string('A', 2048), "Not a valid IANA zone", "Pacific/Unknown" })
        {
            using var invalid = await client.GetAsync(endpoint + "&timeZone=" + Uri.EscapeDataString(value));
            Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
            Assert.Equal("application/problem+json", invalid.Content.Headers.ContentType?.MediaType);
            Assert.True(invalid.Headers.CacheControl?.NoStore);
            var errors = (await invalid.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
            Assert.True(errors.TryGetProperty("TimeZone", out _) || errors.TryGetProperty("timeZone", out _));
            Assert.DoesNotContain(value, errors.GetRawText());
        }

        foreach (var (origin, permitted) in new[] { ("http://localhost:4200", true), ("https://foreign.example.test", false) })
        {
            using var preflight = new HttpRequestMessage(HttpMethod.Options, endpoint);
            preflight.Headers.Add("Origin", origin);
            preflight.Headers.Add("Access-Control-Request-Method", "GET");
            preflight.Headers.Add("Access-Control-Request-Headers", "authorization");
            using var response = await app.GetTestClient().SendAsync(preflight);
            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
            Assert.Equal(permitted, response.Headers.TryGetValues("Access-Control-Allow-Origin", out var allowed));
            if (permitted) Assert.Equal(origin, Assert.Single(allowed!));
        }

        using var success = await client.GetAsync(endpoint);
        Assert.Equal(HttpStatusCode.OK, success.StatusCode);
        Assert.True(success.Headers.CacheControl?.NoStore);
    }

    private static Task<WebApplication> StartAsync(DateTimeOffset? now = null) =>
        TransactionValidationTests.StartAsync(new FixedClock(now ?? TestNow), "Asia/Tokyo");

    private static Task<AppUser> CreateUserAsync(WebApplication app, string name) =>
        TransactionValidationTests.CreateUserAsync(app, $"analytics-{name}@example.test");

    private static async Task<AnalyticsResponse> ReadAsync(
        HttpClient client, string start, string end, string zone = "UTC")
    {
        using var response = await client.GetAsync($"/api/analytics?startDate={start}&endDate={end}&timeZone={zone}");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<AnalyticsResponse>())!;
    }

    private static async Task InsertAsync(
        WebApplication app, AppUser user, params (DateTime Day, TransactionType Type, decimal Amount)[] records)
    {
        await using var scope = app.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.GamblingTransactions.AddRange(records.Select(record => new GamblingTransaction
        {
            UserId = user.Id, TransactionDate = record.Day, Type = record.Type, Amount = record.Amount,
            Category = GamblingCategory.Casino, CreatedAt = TestNow.UtcDateTime, Note = "private test note"
        }));
        await database.SaveChangesAsync();
    }

    private static DateOnly Day(int year, int month, int day) => new(year, month, day);

    private static DateTime At(int year, int month, int day, int hour = 0) =>
        new(year, month, day, hour, 0, 0, DateTimeKind.Utc);

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}
