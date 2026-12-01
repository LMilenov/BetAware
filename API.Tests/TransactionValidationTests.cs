using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using API.Data;
using API.DTOs.Dashboard;
using API.DTOs.Investments;
using API.DTOs.Transactions;
using API.Entities;
using API.Enums;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace API.Tests;

public class TransactionValidationTests
{
    private const string TransactionsUrl = "/api/transactions";
    private static readonly JsonSerializerOptions ApiJson = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    [InvestmentAllocationTests.PostgresFact]
    public async Task PostAndPutApplyTheSameValidationAndLeaveStoredDataUnchangedOnFailure()
    {
        await using var app = await StartAsync();
        var user = await CreateUserAsync(app, "transaction-validation@example.test");
        using var client = await SignInAsync(app, user);
        using var create = await WriteAsync(client, HttpMethod.Post, TransactionsUrl, Payload());
        Assert.Equal(HttpStatusCode.OK, create.StatusCode);

        var initial = Assert.Single(await ReadTransactionsAsync(client));
        var recordUrl = $"{TransactionsUrl}/{initial.Id}";
        using var update = await WriteAsync(client, HttpMethod.Put, recordUrl, Payload());
        Assert.Equal(HttpStatusCode.OK, update.StatusCode);
        var saved = Assert.Single(await ReadTransactionsAsync(client));
        Assert.NotNull(saved.UpdatedAt);

        var invalid = new (string Field, string? Value)[]
        {
            ("amount", null), ("amount", "null"), ("amount", "{}"), ("amount", "true"),
            ("amount", "0"), ("amount", "-0.01"), ("amount", "0.009"),
            ("amount", "0.009999999999999999999999999999999999"),
            ("amount", "100000.01"), ("amount", "12.345"),
            ("amount", "12.340000000000000000000000000000000001"),
            ("amount", "100000.0000000000000000000000000000001"),
            ("amount", "1e1000"), ("amount", "1e-2147483648"), ("amount", "1e2147483648"),
            ("amount", "\"not-a-number\""), ("amount", "\"12.345\""), ("amount", "\"1,000.00\""),
            ("amount", "\"NaN\""), ("amount", "\"12.340000000000000000000000000000000001\""),
            ("type", null), ("type", "null"), ("type", "\"Refund\""), ("type", "99"), ("type", "1"),
            ("type", "\"1\""), ("type", "\"Win, Loss\""),
            ("category", null), ("category", "null"), ("category", "\"Unknown\""),
            ("category", "99"), ("category", "0"), ("category", "\"0\""), ("category", "\"Casino, Slots\""),
            ("note", JsonSerializer.Serialize(new string(' ', 501)))
        };
        foreach (var (field, value) in invalid)
        {
            var payload = Payload(field, value);
            using var post = await WriteAsync(client, HttpMethod.Post, TransactionsUrl, payload);
            using var put = await WriteAsync(client, HttpMethod.Put, recordUrl, payload);
            Assert.Equal(await ValidationMessageAsync(post, field), await ValidationMessageAsync(put, field));
            Assert.Equivalent(saved, Assert.Single(await ReadTransactionsAsync(client)), strict: true);
        }

        using var malformedPost = await WriteAsync(client, HttpMethod.Post, TransactionsUrl, "{");
        using var malformedPut = await WriteAsync(client, HttpMethod.Put, recordUrl, "{");
        Assert.Equal(HttpStatusCode.BadRequest, malformedPost.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, malformedPut.StatusCode);
        Assert.Equivalent(saved, Assert.Single(await ReadTransactionsAsync(client)), strict: true);

        var valid = new (string Amount, decimal Expected, string Type, string Category)[]
        {
            ("0.01", 0.01m, "WIN", "sportsbetting"),
            ("100000.00", 100000m, "loss", "Casino"),
            ("12.340", 12.34m, "Win", "Slots"),
            ("\"12.340\"", 12.34m, "Loss", "Poker"),
            ("\"1.234e1\"", 12.34m, "Win", "Other"),
            ("1.00000000000000000000000000000000000000", 1m, "Loss", "Other")
        };
        foreach (var (literal, expected, type, category) in valid)
        {
            var payload = Payload("amount", literal, new()
            {
                ["type"] = JsonSerializer.Serialize(type), ["category"] = JsonSerializer.Serialize(category),
                ["note"] = JsonSerializer.Serialize(new string('n', 500))
            });
            using var post = await WriteAsync(client, HttpMethod.Post, TransactionsUrl, payload);
            Assert.Equal(HttpStatusCode.OK, post.StatusCode);
            using var put = await WriteAsync(client, HttpMethod.Put, recordUrl, payload);
            Assert.Equal(HttpStatusCode.OK, put.StatusCode);

            var records = await ReadTransactionsAsync(client);
            var edited = Assert.Single(records, item => item.Id == initial.Id);
            Assert.Equal(expected, edited.Amount);
            Assert.Equal(Enum.Parse<TransactionType>(type, true), edited.Type);
            Assert.Equal(Enum.Parse<GamblingCategory>(category, true), edited.Category);
            Assert.Equal(500, edited.Note!.Length);
            Assert.Contains(records, item => item.Id != initial.Id && item.Amount == edited.Amount &&
                item.Type == edited.Type && item.Category == edited.Category && item.Note == edited.Note);
        }
        Assert.Equal(valid.Length + 1, (await ReadTransactionsAsync(client)).Count);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task ValidWritesNormalizeNotesPreserveOwnershipAndFeedExistingStatistics()
    {
        await using var app = await StartAsync();
        var owner = await CreateUserAsync(app, "transaction-owner@example.test");
        var other = await CreateUserAsync(app, "transaction-other@example.test");
        using var anonymous = app.GetTestClient();
        using var client = await SignInAsync(app, owner);
        using var otherClient = await SignInAsync(app, other);

        var extra = new Dictionary<string, string>
        {
            ["id"] = "900", ["userId"] = JsonSerializer.Serialize(other.Id),
            ["createdAt"] = "\"2000-01-01T00:00:00Z\"", ["updatedAt"] = "\"2000-01-01T00:00:00Z\"",
            ["note"] = JsonSerializer.Serialize("  First line\n  second line  ")
        };
        var payload = Payload("amount", "37", extra);
        using var denied = await WriteAsync(anonymous, HttpMethod.Post, TransactionsUrl, payload);
        Assert.Equal(HttpStatusCode.Unauthorized, denied.StatusCode);

        using var post = await WriteAsync(client, HttpMethod.Post, TransactionsUrl, payload);
        Assert.Equal(HttpStatusCode.OK, post.StatusCode);
        Assert.Equal("Transaction created successfully", await ReadMessageAsync(post));
        var created = Assert.Single(await ReadTransactionsAsync(client));
        Assert.Empty(await ReadTransactionsAsync(otherClient));
        Assert.NotEqual(900, created.Id);
        Assert.Null(created.UpdatedAt);
        Assert.Equal("First line\n  second line", created.Note);
        var url = $"{TransactionsUrl}/{created.Id}";

        using var deniedUpdate = await WriteAsync(anonymous, HttpMethod.Put, url, payload);
        Assert.Equal(HttpStatusCode.Unauthorized, deniedUpdate.StatusCode);
        using var foreignRead = await otherClient.GetAsync(url);
        using var foreignEdit = await WriteAsync(otherClient, HttpMethod.Put, url, payload);
        using var foreignDelete = await otherClient.DeleteAsync(url);
        Assert.Equal(HttpStatusCode.NotFound, foreignRead.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, foreignEdit.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, foreignDelete.StatusCode);

        extra["note"] = JsonSerializer.Serialize(" \t\n ");
        using var put = await WriteAsync(client, HttpMethod.Put, url, Payload("amount", "\"37.00\"", extra));
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        Assert.Equal("Transaction updated successfully", await ReadMessageAsync(put));
        var edited = Assert.Single(await ReadTransactionsAsync(client));
        Assert.Equal(created.Id, edited.Id);
        Assert.Equal(created.CreatedAt, edited.CreatedAt);
        Assert.True(edited.CreatedAt.Year > 2000);
        Assert.True(edited.UpdatedAt is { Year: > 2000 });
        Assert.Null(edited.Note);
        Assert.Empty(await ReadTransactionsAsync(otherClient));

        var dashboard = await client.GetFromJsonAsync<DashboardDto>(
            "/api/dashboard?startDate=2026-02-15&endDate=2026-02-15", ApiJson);
        var investments = await client.GetFromJsonAsync<List<InvestmentPotentialDto>>("/api/investments/potential", ApiJson);
        Assert.Equal(37m, dashboard!.TotalLost);
        Assert.Equal(-37m, dashboard.NetResult);
        var etf = Assert.Single(investments!, item => item.InvestmentName == "Global ETF");
        Assert.Equal((37m, 25m, 12m, 26.50m), (etf.InvestableAmount, etf.InvestedAmount, etf.UninvestedAmount, etf.EstimatedValue));
        Assert.Equivalent(dashboard.InvestmentPotential, investments, strict: true);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task TransactionWritesValidateCalendarDatesBeforePersisting()
    {
        var clock = new TestClock(new DateTimeOffset(2026, 1, 1, 0, 30, 0, TimeSpan.Zero));
        await using var app = await StartAsync(clock, "Asia/Tokyo");
        var user = await CreateUserAsync(app, "calendar-writes@example.test");
        using var client = await SignInAsync(app, user);
        using var create = await WriteAsync(client, HttpMethod.Post, TransactionsUrl, DatePayload("2024-02-29"));
        Assert.Equal(HttpStatusCode.OK, create.StatusCode);

        var original = Assert.Single(await ReadTransactionsAsync(client));
        Assert.Equal(new DateOnly(2024, 2, 29), original.TransactionDay);
        Assert.Equal(new DateTime(2024, 2, 29, 12, 0, 0, DateTimeKind.Utc), original.TransactionDate);
        Assert.Equal(DateTimeKind.Utc, original.CreatedAt.Kind);
        Assert.Null(original.UpdatedAt);

        var recordUrl = $"{TransactionsUrl}/{original.Id}";
        using var update = await WriteAsync(client, HttpMethod.Put, recordUrl, DatePayload("2026-01-01T12:00:00.000Z"));
        Assert.Equal(HttpStatusCode.OK, update.StatusCode);
        var saved = Assert.Single(await ReadTransactionsAsync(client));
        Assert.Equal(new DateOnly(2026, 1, 1), saved.TransactionDay);
        Assert.Equal(new DateTime(2026, 1, 1, 12, 0, 0, DateTimeKind.Utc), saved.TransactionDate);
        Assert.Equal(DateTimeKind.Utc, saved.TransactionDate.Kind);
        Assert.Equal(original.CreatedAt, saved.CreatedAt);
        Assert.Equal(DateTimeKind.Utc, saved.UpdatedAt?.Kind);

        var invalid = new (string Field, string? Literal)[]
        {
            ("transactionDate", null), ("transactionDate", "null"), ("transactionDate", "\"\""),
            ("transactionDate", "\"not-a-date\""), ("transactionDate", "\"2026-1-01\""),
            ("transactionDate", "\"2025-02-29\""), ("transactionDate", "\"0001-01-01\""),
            ("transactionDate", "\"9999-12-31\""), ("transactionDate", "\"0001-01-01T12:00:00Z\""),
            ("transactionDate", "\"2026-01-01T00:30:00Z\""),
            ("transactionDate", "\"2026-01-01T12:00:00+00:00\""),
            ("transactionDate", "\"2026-01-01T12:00:00.001Z\""),
            ("transactionDate", "\"2026-01-02\""),
            ("timeZone", "null"), ("timeZone", "\"\""), ("timeZone", "\"Invalid/Zone\""),
            ("timeZone", "\"Eastern Standard Time\""), ("timeZone", "\"+02:00\"")
        };
        foreach (var (field, literal) in invalid)
        {
            var payload = Payload(field, literal);
            if (field == "timeZone")
            {
                payload = Payload(field, literal, new() { ["transactionDate"] = "\"2026-01-01\"" });
            }
            using var post = await WriteAsync(client, HttpMethod.Post, TransactionsUrl, payload);
            using var put = await WriteAsync(client, HttpMethod.Put, recordUrl, payload);
            Assert.Equal(await ValidationMessageAsync(post, field), await ValidationMessageAsync(put, field));
            Assert.Equivalent(saved, Assert.Single(await ReadTransactionsAsync(client)), strict: true);
        }
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task TimeZoneDeterminesTodayButDoesNotReinterpretTheSelectedDay()
    {
        var clock = new TestClock(new DateTimeOffset(2025, 12, 31, 23, 30, 0, TimeSpan.Zero));
        await using var app = await StartAsync(clock, "Asia/Tokyo");
        var user = await CreateUserAsync(app, "calendar-zones@example.test");
        using var client = await SignInAsync(app, user);

        var cases = new (string Utc, string Day, string? Zone, bool Accepted)[]
        {
            ("2025-12-31T23:30:00Z", "2026-01-01", "Europe/Sofia", true),
            ("2025-12-31T23:30:00Z", "2026-01-01", "Asia/Tokyo", true),
            ("2025-12-31T23:30:00Z", "2026-01-01", "America/New_York", false),
            ("2025-12-31T23:30:00Z", "2026-01-01", "UTC", false),
            ("2025-12-31T23:30:00Z", "2026-01-01", null, false),
            ("2025-12-31T23:30:00Z", "2025-12-31", null, true),
            ("2026-01-01T00:30:00Z", "2026-01-01", "America/New_York", false),
            ("2026-03-08T04:30:00Z", "2026-03-08", "America/New_York", false),
            ("2026-03-09T04:30:00Z", "2026-03-09", "America/New_York", true),
            ("2026-03-28T21:30:00Z", "2026-03-29", "Europe/Sofia", false),
            ("2026-03-29T21:30:00Z", "2026-03-30", "Europe/Sofia", true),
            ("2026-10-25T21:30:00Z", "2026-10-26", "Europe/Sofia", false),
            ("2026-11-01T05:30:00Z", "2026-11-01", "America/New_York", true),
            ("2026-11-01T06:30:00Z", "2026-11-01", "America/New_York", true)
        };
        foreach (var (utc, day, zone, accepted) in cases)
        {
            clock.Now = DateTimeOffset.Parse(utc, System.Globalization.CultureInfo.InvariantCulture);
            using var response = await WriteAsync(client, HttpMethod.Post, TransactionsUrl, DatePayload(day, zone));
            if (accepted)
            {
                Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            }
            else
            {
                Assert.Equal("The transaction date cannot be in the future.",
                    await ValidationMessageAsync(response, "transactionDate"));
            }
        }

        var records = await ReadTransactionsAsync(client);
        Assert.Equal(cases.Count(item => item.Accepted), records.Count);
        Assert.All(records, record =>
        {
            Assert.Equal(TimeSpan.FromHours(12), record.TransactionDate.TimeOfDay);
            Assert.Equal(DateOnly.FromDateTime(record.TransactionDate), record.TransactionDay);
        });
        Assert.Equal(cases.Where(item => item.Accepted).Select(item => DateOnly.ParseExact(item.Day, "yyyy-MM-dd"))
            .OrderBy(day => day), records.Select(item => item.TransactionDay!.Value).OrderBy(day => day));
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task DateRangesKeepFiniteDatesAndPreserveUndatedRecordsInAllTimeTotals()
    {
        var clock = new TestClock(new DateTimeOffset(2025, 12, 31, 23, 30, 0, TimeSpan.Zero));
        await using var app = await StartAsync(clock, "Asia/Tokyo");
        var user = await CreateUserAsync(app, "calendar-filter@example.test");
        var other = await CreateUserAsync(app, "calendar-filter-other@example.test");
        var start = new DateTime(2025, 12, 31, 0, 0, 0, DateTimeKind.Utc);
        var january = start.AddDays(1);
        var timestamps = new[] { DateTime.MinValue, start.AddTicks(-10), start, january.AddMinutes(30),
            january.AddDays(1).AddTicks(-10), january.AddDays(1), DateTime.MaxValue };
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            Assert.Equal("Asia/Tokyo", await database.Database.SqlQueryRaw<string>(
                """SELECT current_setting('TimeZone') AS "Value" """).SingleAsync());
            database.GamblingTransactions.AddRange(timestamps.Select((timestamp, index) => new GamblingTransaction
            {
                UserId = user.Id, TransactionDate = DateTime.SpecifyKind(timestamp, DateTimeKind.Utc),
                CreatedAt = start, Amount = index + 1, Type = TransactionType.Loss, Category = GamblingCategory.Casino
            }));
            database.GamblingTransactions.Add(new GamblingTransaction
            {
                UserId = other.Id, TransactionDate = start, CreatedAt = start, Amount = 999,
                Type = TransactionType.Loss, Category = GamblingCategory.Casino
            });
            await database.SaveChangesAsync();
        }

        using var client = await SignInAsync(app, user);
        var unfiltered = await ReadTransactionsAsync(client);
        Assert.Equal(timestamps, unfiltered.Select(item => item.TransactionDate).OrderBy(timestamp => timestamp));
        Assert.Equal(2, unfiltered.Count(item => item.TransactionDay is null));
        var legacyRecord = Assert.Single(unfiltered, item => item.TransactionDate == january.AddMinutes(30));
        Assert.Equal(new DateOnly(2026, 1, 1), legacyRecord.TransactionDay);
        using var datedDetail = await client.GetAsync($"{TransactionsUrl}/{legacyRecord.Id}");
        using var datedJson = JsonDocument.Parse(await datedDetail.Content.ReadAsStringAsync());
        Assert.Equal("2026-01-01", datedJson.RootElement.GetProperty("transactionDay").GetString());
        var unknown = Assert.Single(unfiltered, item => item.TransactionDate == DateTime.MinValue);
        using var unknownDetail = await client.GetAsync($"{TransactionsUrl}/{unknown.Id}");
        using var json = JsonDocument.Parse(await unknownDetail.Content.ReadAsStringAsync());
        Assert.Equal(JsonValueKind.String, json.RootElement.GetProperty("transactionDate").ValueKind);
        Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("transactionDay").ValueKind);

        var allTime = await client.GetFromJsonAsync<DashboardDto>("/api/dashboard", ApiJson);
        Assert.Equal((7, 2, 28m), (allTime!.TotalTransactions, allTime.UndatedTransactions, allTime.TotalLost));
        Assert.Equal(20m, allTime.MonthlyStatistics.Sum(month => month.TotalLost));
        var investments = await client.GetFromJsonAsync<List<InvestmentPotentialDto>>("/api/investments/potential", ApiJson);
        Assert.Equivalent(allTime.InvestmentPotential, investments, strict: true);

        const string period = "startDate=2025-12-31&endDate=2026-01-01";
        var transactions = await client.GetFromJsonAsync<List<TransactionDto>>($"{TransactionsUrl}?{period}", ApiJson);
        Assert.Equal(new[] { 5m, 4m, 3m }, transactions!.Select(item => item.Amount));
        var dashboard = await client.GetFromJsonAsync<DashboardDto>($"/api/dashboard?{period}&type=Loss&category=Casino", ApiJson);
        Assert.Equal((3, 0, 12m), (dashboard!.TotalTransactions, dashboard.UndatedTransactions, dashboard.TotalLost));
        Assert.Equal(new[] { (2025, 12, 3m), (2026, 1, 9m) },
            dashboard.MonthlyStatistics.Select(month => (month.Year, month.Month, month.TotalLost)));
        Assert.All(dashboard.InvestmentPotential, scenario => Assert.Equal(12m, scenario.InvestableAmount));
        var categories = await client.GetFromJsonAsync<List<CategoryStatisticsDto>>($"/api/dashboard/categories?{period}", ApiJson);
        Assert.Equivalent(dashboard.CategoryStatistics, categories, strict: true);

        var months = await client.GetFromJsonAsync<List<MonthlyStatisticsDto>>("/api/dashboard/monthly?year=2026", ApiJson);
        Assert.Equal(12, months!.Count);
        Assert.Equal(15m, months[0].TotalLost);
        Assert.All(months.Skip(1), month => Assert.Equal(0m, month.TotalLost));
        var defaultMonths = await client.GetFromJsonAsync<List<MonthlyStatisticsDto>>("/api/dashboard/monthly", ApiJson);
        Assert.All(defaultMonths!, month => Assert.Equal(2025, month.Year));
        Assert.Equal(5m, defaultMonths![11].TotalLost);

        foreach (var query in new[] { "startDate=2025-12-31", "endDate=2026-01-01" })
        {
            var openRange = await client.GetFromJsonAsync<List<TransactionDto>>($"{TransactionsUrl}?{query}", ApiJson);
            Assert.Equal(4, openRange!.Count);
            Assert.All(openRange, record => Assert.NotNull(record.TransactionDay));
        }
        foreach (var endpoint in new[] { TransactionsUrl, "/api/dashboard", "/api/dashboard/categories" })
        {
            foreach (var query in new[] { "startDate=2026-01-02&endDate=2026-01-01",
                "endDate=9999-12-31", "startDate=0001-01-01", "startDate=", "startDate=2025-02-29",
                "startDate=2026-01-01T12:00:00Z" })
            {
                using var invalid = await client.GetAsync($"{endpoint}?{query}");
                Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
            }
        }
        Assert.Equivalent(unfiltered, await ReadTransactionsAsync(client), strict: true);

        using var sameDayEdit = await WriteAsync(client, HttpMethod.Put, $"{TransactionsUrl}/{legacyRecord.Id}",
            DatePayload("2026-01-01", "Asia/Tokyo"));
        Assert.Equal(HttpStatusCode.OK, sameDayEdit.StatusCode);
        var updatedLegacy = Assert.Single(await ReadTransactionsAsync(client), item => item.Id == legacyRecord.Id);
        Assert.Equal(legacyRecord.TransactionDate, updatedLegacy.TransactionDate);
        Assert.Equal(legacyRecord.CreatedAt, updatedLegacy.CreatedAt);

        using var repair = await WriteAsync(client, HttpMethod.Put, $"{TransactionsUrl}/{unknown.Id}", DatePayload("2025-12-31"));
        Assert.Equal(HttpStatusCode.OK, repair.StatusCode);
        var repaired = Assert.Single(await ReadTransactionsAsync(client), item => item.Id == unknown.Id);
        Assert.Equal(new DateOnly(2025, 12, 31), repaired.TransactionDay);
        Assert.Equal(start.AddHours(12), repaired.TransactionDate);
        Assert.Equal(unknown.CreatedAt, repaired.CreatedAt);
    }

    internal static async Task<WebApplication> StartAsync(TimeProvider? clock = null, string sessionTimeZone = "UTC")
    {
        var port = ushort.Parse(Environment.GetEnvironmentVariable("BETAWARE_TEST_POSTGRES_PORT")!);
        var app = await AccountLockoutTests.StartAsync(builder =>
        {
            builder.Configuration["ConnectionStrings:DefaultConnection"] =
                $"Host=127.0.0.1;Port={port};Database=betaware_transactions_{Guid.NewGuid():N};Username=postgres;SSL Mode=Disable;Pooling=false;Timezone={sessionTimeZone}";
            if (clock is not null)
            {
                builder.Services.AddSingleton(clock);
            }
        });
        await using var scope = app.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.False(database.Database.HasPendingModelChanges());
        await database.Database.EnsureCreatedAsync();
        await InvestmentScenarioSeeder.SeedAsync(scope.ServiceProvider);
        return app;
    }

    internal static async Task<AppUser> CreateUserAsync(WebApplication app, string email)
    {
        var user = await AccountLockoutTests.CreateUserAsync(app, email);
        await using var scope = app.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.Users.Add(user);
        await database.SaveChangesAsync();
        return user;
    }

    internal static async Task<HttpClient> SignInAsync(WebApplication app, AppUser user)
    {
        var client = app.GetTestClient();
        using var login = await client.PostAsJsonAsync("/api/account/login",
            new { email = user.Email, password = AccountLockoutTests.Password });
        login.EnsureSuccessStatusCode();
        var response = await login.Content.ReadFromJsonAsync<Dictionary<string, string>>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", response!["token"]);
        return client;
    }

    private static string Payload(string? field = null, string? literal = null, Dictionary<string, string>? additional = null)
    {
        var fields = new Dictionary<string, string>
        {
            ["amount"] = "25.00", ["type"] = "\"Loss\"", ["category"] = "\"Casino\"",
            ["transactionDate"] = "\"2026-02-15T12:00:00Z\""
        };
        foreach (var (key, value) in additional ?? [])
        {
            fields[key] = value;
        }
        if (field is not null)
        {
            if (literal is null)
            {
                fields.Remove(field);
            }
            else
            {
                fields[field] = literal;
            }
        }
        return "{" + string.Join(",", fields.Select(item => $"{JsonSerializer.Serialize(item.Key)}:{item.Value}")) + "}";
    }

    private static string DatePayload(string date, string? zone = null) =>
        Payload("timeZone", zone is null ? null : JsonSerializer.Serialize(zone),
            new() { ["transactionDate"] = JsonSerializer.Serialize(date) });

    private static async Task<HttpResponseMessage> WriteAsync(HttpClient client, HttpMethod method, string url, string payload)
    {
        using var request = new HttpRequestMessage(method, url) { Content = new StringContent(payload, Encoding.UTF8, "application/json") };
        return await client.SendAsync(request);
    }

    private static async Task<List<TransactionDto>> ReadTransactionsAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<List<TransactionDto>>(TransactionsUrl, ApiJson))!;

    private static async Task<string> ReadMessageAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<Dictionary<string, string>>())!["message"];

    private static async Task<string> ValidationMessageAsync(HttpResponseMessage response, string field)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var body = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        var error = Assert.Single(body!.Errors, entry => entry.Key.Replace("$.", "")
            .Equals(field, StringComparison.OrdinalIgnoreCase));
        var message = Assert.Single(error.Value);
        Assert.True(message.StartsWith("Enter", StringComparison.Ordinal) ||
            message.StartsWith("Select", StringComparison.Ordinal) ||
            message.StartsWith("The transaction date", StringComparison.Ordinal), message);
        return message;
    }

    private sealed class TestClock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }
}
