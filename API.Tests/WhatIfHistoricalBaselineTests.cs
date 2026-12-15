using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using API.Data;
using API.DTOs.WhatIf;
using API.Entities;
using API.Enums;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace API.Tests;

public sealed class WhatIfHistoricalBaselineTests
{
    private const string Root = "/api/what-if/historical-baseline";
    private static readonly DateTimeOffset Now = new(2028, 3, 1, 1, 30, 0, TimeSpan.Zero);

    [InvestmentAllocationTests.PostgresFact]
    public async Task OwnerAndAdminAreIsolatedAndFinancialResponsesAreNoStore()
    {
        var meter = new BaselineQueryMeter();
        await using var app = await StartAsync(meter: meter);
        var owner = await CreateUser(app, "owner");
        var admin = await CreateUser(app, "admin", admin: true);
        await Insert(app, owner,
            (At(2027, 3, 1), TransactionType.Loss, 1500m),
            (At(2027, 3, 1, 12), TransactionType.Win, 300m),
            (At(2027, 2, 28, 23), TransactionType.Loss, 410m),
            (At(2028, 3, 1), TransactionType.Loss, 420m));
        await Insert(app, admin, (At(2028, 2, 29, 12), TransactionType.Loss, 120m));
        using var anonymous = app.GetTestClient();
        using var denied = await anonymous.GetAsync(Root);
        Assert.Equal(HttpStatusCode.Unauthorized, denied.StatusCode);
        Assert.Equal("no-store", denied.Headers.CacheControl?.ToString());
        Assert.Equal(0, meter.Reads);

        using var client = await TransactionValidationTests.SignInAsync(app, owner);
        using var elevated = await TransactionValidationTests.SignInAsync(app, admin);
        const string analytics = "/api/analytics?startDate=2027-03-01&endDate=2027-03-31";
        var before = await client.GetStringAsync(analytics);
        var actual = await Read(client, "?userId=" + Uri.EscapeDataString(admin.Id));
        Assert.Equal(new WhatIfHistoricalBaselineDto("EUR", new(2028, 3, 1), new(2027, 3, 1), new(2028, 2, 29),
            12, 2, 0, 0, "1500.00", "300.00", "100.00", "Available"), actual);
        Assert.Equal(1, meter.Reads);
        var adminResult = await Read(elevated, "?userId=" + Uri.EscapeDataString(owner.Id));
        Assert.Equal("120.00", adminResult.GrossLosses);
        Assert.Equal("10.00", adminResult.MonthlyBaseline);
        Assert.Equal(1, adminResult.ValidTransactionCount);
        Assert.Equal(2, meter.Reads);
        Assert.Equal(before, await client.GetStringAsync(analytics));

        meter.Fail = true;
        using var failed = await client.GetAsync(Root);
        Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task TimeZoneValidationUsesSafeProblemDetails()
    {
        await using var app = await StartAsync();
        using var client = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "zones"));
        foreach (var query in new[] { "?timeZone=", "?timeZone=UTC&timeZone=UTC", "?timeZone=%20",
                     "?timeZone=%2B03%3A00", "?timeZone=Eastern%20Standard%20Time", "?timeZone=Unknown%2FZone",
                     "?timeZone=" + new string('a', 101) })
        {
            using var response = await client.GetAsync(Root + query);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
            var body = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("invalid_time_zone", body.GetProperty("code").GetString());
            Assert.True(body.GetProperty("errors").TryGetProperty("timeZone", out _));
        }
    }

    [FinancialGoalsTests.GoalsPostgresTheory]
    [InlineData("2028-03-01T01:30:00Z", null, "2028-03-01", "2027-03-01", "2028-02-29", true)]
    [InlineData("2028-03-01T00:00:00Z", "UTC", "2028-03-01", "2027-03-01", "2028-02-29", true)]
    [InlineData("2028-03-01T01:30:00Z", "America/New_York", "2028-02-29", "2027-02-01", "2028-01-31", false)]
    [InlineData("2028-02-29T22:00:00Z", "Europe/Sofia", "2028-03-01", "2027-03-01", "2028-02-29", true)]
    [InlineData("2028-02-29T15:00:00Z", "Asia/Tokyo", "2028-03-01", "2027-03-01", "2028-02-29", true)]
    [InlineData("2026-03-08T07:00:00Z", "America/New_York", "2026-03-08", "2025-03-01", "2026-02-28", false)]
    [InlineData("2026-03-29T01:00:00Z", "Europe/Sofia", "2026-03-29", "2025-03-01", "2026-02-28", false)]
    [InlineData("2027-12-31T15:00:00Z", "Asia/Tokyo", "2028-01-01", "2027-01-01", "2027-12-31", false)]
    public async Task CalendarUsesSelectedZoneForTodayAndStoredUtcCalendarForTransactions(
        string instant, string? zone, string asOf, string start, string end, bool includesLeapDay)
    {
        await using var app = await StartAsync(DateTimeOffset.Parse(instant, System.Globalization.CultureInfo.InvariantCulture));
        var user = await CreateUser(app, "calendar");
        await Insert(app, user, (At(2028, 2, 29, 12), TransactionType.Loss, 120m));
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        var result = await Read(client, zone is null ? "" : "?timeZone=" + Uri.EscapeDataString(zone));
        Assert.Equal(DateOnly.ParseExact(asOf, "yyyy-MM-dd"), result.AsOfDate);
        Assert.Equal(DateOnly.ParseExact(start, "yyyy-MM-dd"), result.StartDate);
        Assert.Equal(DateOnly.ParseExact(end, "yyyy-MM-dd"), result.EndDate);
        Assert.Equal(12, result.MonthCount);
        Assert.Equal(includesLeapDay ? "10.00" : null, result.MonthlyBaseline);
        Assert.Equal(includesLeapDay ? "Available" : "NoHistory", result.Status);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task DataQualitySeparatesMissingInvalidMixedAndUndatedData()
    {
        await using var app = await StartAsync();
        var user = await CreateUser(app, "quality");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        await Insert(app, user, (At(2028, 3, 1, 12), TransactionType.Loss, 990m));
        var empty = await Read(client);
        Assert.Equal("NoHistory", empty.Status);
        Assert.Null(empty.GrossLosses);
        Assert.Null(empty.Wins);
        Assert.Null(empty.MonthlyBaseline);

        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var july = At(2027, 7, 1, 12);
        var loss = (int)TransactionType.Loss;
        var category = (int)GamblingCategory.Casino;
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO "GamblingTransactions" ("UserId", "Type", "Category", "TransactionDate", "CreatedAt", "Amount")
            VALUES ({user.Id}, {loss}, {category}, {july}, {july}, 'NaN'::numeric),
                   ({user.Id}, {loss}, {category}, {july}, {july}, 'Infinity'::numeric),
                   ({user.Id}, {loss}, {category}, {july}, {july}, '1e1000'::numeric),
                   ({user.Id}, {loss}, {category}, '-infinity', {july}, 5),
                   ({user.Id}, {loss}, {category}, 'infinity', {july}, 6)
            """);
        await Insert(app, user, (july, TransactionType.Loss, 0.001m), (july, (TransactionType)999, 5m),
            (At(2026, 12, 31), TransactionType.Loss, 0m));

        var invalid = await Read(client);
        Assert.Equal("Unavailable", invalid.Status);
        Assert.Equal(5, invalid.InvalidInRangeCount);
        Assert.Equal(2, invalid.UndatedCount);
        Assert.Equal(0, invalid.ValidTransactionCount);
        Assert.Null(invalid.GrossLosses);
        Assert.Null(invalid.Wins);
        Assert.Null(invalid.MonthlyBaseline);

        await Insert(app, user, (july, TransactionType.Loss, 100m), (july, TransactionType.Win, 200m));
        var mixed = await Read(client);
        Assert.Equal("Available", mixed.Status);
        Assert.Equal("100.00", mixed.GrossLosses);
        Assert.Equal("200.00", mixed.Wins);
        Assert.Equal("0.00", mixed.MonthlyBaseline);
        Assert.Equal(2, mixed.ValidTransactionCount);
        Assert.Equal(5, mixed.InvalidInRangeCount);
        Assert.Equal(2, mixed.UndatedCount);
    }

    [FinancialGoalsTests.GoalsPostgresTheory]
    [InlineData(0, 0, "0.00", "Available")]
    [InlineData(0, 5, "0.00", "Available")]
    [InlineData(0, 6, "0.01", "Available")]
    [InlineData(12, 5, "100000.00", "Available")]
    [InlineData(12, 6, null, "AboveLimit")]
    [InlineData(24, 6, null, "AboveLimit")]
    public async Task RoundingUsesAllTwelveMonthsAndAppliesBeforeLimit(int largeRows, int cents, string? expected, string status)
    {
        await using var app = await StartAsync();
        var user = await CreateUser(app, "rounding");
        var date = At(2027, 7, 1, 12);
        var rows = Enumerable.Repeat((date, TransactionType.Loss, 100000m), largeRows).ToList();
        if (cents == 0)
        {
            rows.Add((date, TransactionType.Loss, 1m));
            rows.Add((date, TransactionType.Win, 1m));
        }
        else
            rows.Add((date, TransactionType.Loss, cents / 100m));
        await Insert(app, user, rows.ToArray());
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        var result = await Read(client);
        Assert.Equal(status, result.Status);
        Assert.Equal(expected, result.MonthlyBaseline);
        var gross = cents == 0 ? "1.00" : largeRows switch
        {
            0 => "0.0" + cents,
            12 => "1200000.0" + cents,
            _ => "2400000.06"
        };
        Assert.Equal(gross, result.GrossLosses);
        Assert.Equal(cents == 0 ? "1.00" : "0.00", result.Wins);
    }

    private static async Task<WebApplication> StartAsync(DateTimeOffset? instant = null, BaselineQueryMeter? meter = null)
    {
        var connection = FinancialGoalsTests.Connection("what_if");
        var app = await AccountLockoutTests.StartAsync(builder =>
        {
            builder.Services.RemoveAll<IUserStore<AppUser>>();
            builder.Configuration["ConnectionStrings:DefaultConnection"] = connection + ";Timezone=Asia/Tokyo";
            builder.Services.AddSingleton<TimeProvider>(new FixedClock(instant ?? Now));
            if (meter is not null)
                builder.Services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(meter));
        });
        await using var scope = app.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
        return app;
    }

    private static async Task<AppUser> CreateUser(WebApplication app, string name, bool admin = false)
    {
        await using var scope = app.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        var email = name + "@example.test";
        var user = new AppUser { Email = email, UserName = email, EmailConfirmed = true, DisplayName = name };
        Assert.True((await users.CreateAsync(user, AccountLockoutTests.Password)).Succeeded);
        if (admin)
        {
            var roles = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>();
            Assert.True((await roles.CreateAsync(new IdentityRole("Admin"))).Succeeded);
            Assert.True((await users.AddToRoleAsync(user, "Admin")).Succeeded);
        }
        return user;
    }

    private static async Task Insert(WebApplication app, AppUser user,
        params (DateTime Date, TransactionType Type, decimal Amount)[] records)
    {
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.GamblingTransactions.AddRange(records.Select(record => new GamblingTransaction
        {
            UserId = user.Id, TransactionDate = record.Date, Type = record.Type, Amount = record.Amount,
            Category = GamblingCategory.Casino, CreatedAt = Now.UtcDateTime
        }));
        await db.SaveChangesAsync();
    }

    private static async Task<WhatIfHistoricalBaselineDto> Read(HttpClient client, string query = "")
    {
        using var response = await client.GetAsync(Root + query);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
        return (await response.Content.ReadFromJsonAsync<WhatIfHistoricalBaselineDto>())!;
    }

    private static DateTime At(int year, int month, int day, int hour = 0) =>
        new(year, month, day, hour, 0, 0, DateTimeKind.Utc);

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private sealed class BaselineQueryMeter : DbCommandInterceptor
    {
        private int reads;
        internal int Reads => Volatile.Read(ref reads);
        internal bool Fail { get; set; }

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result,
            CancellationToken cancellationToken = default)
        {
            if (command.CommandText.Contains("\"MonthlyCents\"", StringComparison.Ordinal))
            {
                Interlocked.Increment(ref reads);
                if (Fail)
                    throw new InvalidOperationException("Synthetic database failure.");
            }
            return base.ReaderExecutingAsync(command, eventData, result, cancellationToken);
        }
    }
}
