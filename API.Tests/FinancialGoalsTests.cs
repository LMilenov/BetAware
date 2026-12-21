using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using API.Data;
using API.Entities;
using API.Entities.FinancialGoals;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;

using Xunit;

namespace API.Tests;

public sealed partial class FinancialGoalsTests
{
    private const string Root = "/api/financial-goals";
    private const string Origin = "https://betaware-client.onrender.com";
    private static readonly DateTimeOffset Now = new(2028, 3, 1, 1, 30, 0, TimeSpan.Zero);

    [InvestmentAllocationTests.PostgresFact]
    public async Task OwnerCRUDReplayProgressAndDeletionMarker()
    {
        await using var app = await StartAsync();
        var user = await CreateUser(app, "owner");
        using var owner = await TransactionValidationTests.SignInAsync(app, user);
        using var anonymous = app.GetTestClient();
        using var denied = await anonymous.GetAsync(Root);
        Assert.Equal(HttpStatusCode.Unauthorized, denied.StatusCode);
        Assert.Equal("no-store", denied.Headers.CacheControl?.ToString());

        var goalRequest = Guid.NewGuid();
        var contributionKey = Guid.NewGuid();
        var create = Goal(goalRequest, target: "100.00", name: "  Fixed goal  ");
        using var created = await Send(owner, HttpMethod.Post, Root, create, 201);
        var goal = await Json(created);
        Assert.Equal("Fixed goal", S(goal, "name"));
        Assert.Equal("1", S(goal, "version"));
        Assert.Equal("0.00", S(goal, "savedAmount"));
        Assert.Equal("Active", S(goal, "status"));
        Assert.Equal("2028-03-01", S(goal, "asOfDate"));
        Assert.Equal("no-store", created.Headers.CacheControl?.ToString());
        var url = created.Headers.Location!.PathAndQuery;
        var id = goal.GetProperty("id").GetGuid();

        var payload = Contribution(contributionKey, "100.00");
        using var deposit = await Send(owner, HttpMethod.Post, url + "/contributions", payload, 201, "1");
        var done = (await Json(deposit)).GetProperty("goal");
        Assert.Equal("100.00", S(done, "savedAmount"));
        Assert.Equal("Completed", S(done, "status"));
        Assert.Equal("0.00", S(done, "requiredMonthlySavings"));
        Assert.Equal("2", S(done, "version"));
        var entryUrl = deposit.Headers.Location!.PathAndQuery;
        var entryId = Guid.Parse(entryUrl.Split('/').Last());

        using var replay = await Send(owner, HttpMethod.Post, url + "/contributions", payload, 200, "1");
        Assert.Equal(entryId, (await Json(replay)).GetProperty("contribution").GetProperty("id").GetGuid());
        using var goalReplay = await Send(owner, HttpMethod.Post, Root, Goal(goalRequest, "100.00", "Fixed goal"), 200);
        Assert.Equal("2", S(await Json(goalReplay), "version"));
        using var conflict = await Send(owner, HttpMethod.Post, url + "/contributions", Contribution(contributionKey, "99.00"), 409, "1");
        Assert.Equal("request_id_conflict", S(await Json(conflict), "code"));
        using var getEntry = await Send(owner, HttpMethod.Get, entryUrl, null, 200);
        Assert.Equal("100.00", S(await Json(getEntry), "amount"));

        using var stale = await Send(owner, HttpMethod.Put, entryUrl, ContributionEdit("20.00"), 412, "1");
        using var corrected = await Send(owner, HttpMethod.Put, entryUrl, ContributionEdit("20.00"), 200, "2");
        var active = (await Json(corrected)).GetProperty("goal");
        Assert.Equal("Active", S(active, "status"));
        Assert.Equal("20.00", S(active, "savedAmount"));
        Assert.Equal("80.00", S(active, "remainingAmount"));
        Assert.Equal("20.00", S(active, "progressPercent"));
        using var extra = await Send(owner, HttpMethod.Post, url + "/contributions", Contribution(Guid.NewGuid(), "30.00"), 201, "3");
        Assert.Equal("50.00", S((await Json(extra)).GetProperty("goal"), "savedAmount"));
        using var removedExtra = await Send(owner, HttpMethod.Delete, extra.Headers.Location!.PathAndQuery, null, 200, "4");
        Assert.Equal("20.00", S(await Json(removedExtra), "savedAmount"));
        using var correctedReplay = await Send(owner, HttpMethod.Post, url + "/contributions", payload, 409, "1");
        using var deleted = await Send(owner, HttpMethod.Delete, entryUrl, null, 200, "5");
        Assert.Equal("0.00", S(await Json(deleted), "savedAmount"));
        using var missing = await Send(owner, HttpMethod.Get, entryUrl, null, 404);
        using var deletedReplay = await Send(owner, HttpMethod.Post, url + "/contributions", payload, 409, "6");
        using var history = await Send(owner, HttpMethod.Get, url + "/contributions", null, 200);
        Assert.Empty((await Json(history)).GetProperty("items").EnumerateArray());

        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var marker = await db.GoalContributions.AsNoTracking().SingleAsync(entry => entry.Id == entryId);
        Assert.Equal((id, contributionKey), (marker.GoalId, marker.RequestId));
        Assert.Equal(Now, marker.DeletedAtUtc);
        Assert.Null(marker.Amount);
        Assert.Null(marker.ContributionDate);
        Assert.Null(marker.Note);
        Assert.Null(marker.CreatedAtUtc);
        Assert.Null(marker.UpdatedAtUtc);

        using var changed = await Send(owner, HttpMethod.Put, url, GoalEdit("500.00", "Fixed goal"), 200, "6");
        using var reverted = await Send(owner, HttpMethod.Put, url, GoalEdit("100.00", "Fixed goal"), 200, "7");
        using var editedGoalReplay = await Send(owner, HttpMethod.Post, Root, create, 409);
        using var summary = await Send(owner, HttpMethod.Get, Root + "/dashboard-summary", null, 200);
        Assert.Equal(id, (await Json(summary)).GetProperty("featuredGoal").GetProperty("id").GetGuid());
        using var hardDelete = await Send(owner, HttpMethod.Delete, url, null, 204, "8");
        Assert.False(await db.GoalContributions.AnyAsync(entry => entry.Id == entryId));
        using var recreate = await Send(owner, HttpMethod.Post, Root, create, 201);
        Assert.NotEqual(id, (await Json(recreate)).GetProperty("id").GetGuid());
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task OwnerNestedAndAdminBoundariesAndCors()
    {
        await using var app = await StartAsync();
        using var owner = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "owner"));
        using var other = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "admin", admin: true));
        using var first = await Send(owner, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 201);
        var url = first.Headers.Location!.PathAndQuery;
        using var second = await Send(owner, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 201);
        var otherGoalUrl = second.Headers.Location!.PathAndQuery;
        using var contribution = await Send(owner, HttpMethod.Post, url + "/contributions", Contribution(Guid.NewGuid()), 201, "1");
        var entryUrl = contribution.Headers.Location!.PathAndQuery;

        foreach (var endpoint in new[] { url, url + "/contributions", entryUrl })
        {
            using var foreign = await Send(other, HttpMethod.Get, endpoint, null, 404);
            Assert.Equal("resource_not_found", S(await Json(foreign), "code"));
        }
        using var writeForeign = await Send(other, HttpMethod.Put, url, GoalEdit("300.00", "Other"), 404);
        using var deleteForeign = await Send(other, HttpMethod.Delete, entryUrl, null, 404);
        using var nestedMismatch = await Send(owner, HttpMethod.Put,
            otherGoalUrl + "/contributions/" + entryUrl.Split('/').Last(), ContributionEdit("1.00"), 404);
        using var foreignSummary = await Send(other, HttpMethod.Get, Root + "/dashboard-summary", null, 200);
        Assert.Equal(0, (await Json(foreignSummary)).GetProperty("activeCount").GetInt32());
        using var foreignList = await Send(other, HttpMethod.Get, Root, null, 200);
        Assert.Empty((await Json(foreignList)).GetProperty("items").EnumerateArray());

        foreach (var (endpoint, method) in new[] { (url, "PUT"), (entryUrl, "DELETE"),
            ("/api/account/login", "POST"), ("/api/transactions/1", "PUT") })
        {
            using var preflight = await Preflight(owner, endpoint, method, Origin);
            Assert.Equal(HttpStatusCode.NoContent, preflight.StatusCode);
            Assert.Equal(Origin, Assert.Single(preflight.Headers.GetValues("Access-Control-Allow-Origin")));
            Assert.Contains(method, preflight.Headers.GetValues("Access-Control-Allow-Methods"));
            var headers = string.Join(",", preflight.Headers.GetValues("Access-Control-Allow-Headers"));
            foreach (var header in new[] { "authorization", "content-type", "if-match" })
                Assert.Contains(header, headers, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("Access-Control-Allow-Credentials", preflight.Headers.Select(header => header.Key));
        }
        using var rejected = await Preflight(owner, url, "PUT", "https://example.test");
        Assert.False(rejected.Headers.Contains("Access-Control-Allow-Origin"));
        Assert.False(rejected.Headers.Contains("Access-Control-Allow-Credentials"));
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task StrictValidationAndPreconditionOrder()
    {
        await using var app = await StartAsync();
        using var owner = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "validation"));

        var canonical = JsonSerializer.Serialize(Goal(Guid.NewGuid()));
        foreach (var input in new[] { canonical.Replace("\"1000.00\"", "1000.00"), canonical.Replace("1000.00", "0.001"),
            canonical.Replace("1000.00", "1000000.01"), canonical.Replace("1000.00", "0.00"), canonical.Replace("1000.00", "0001.00"),
            canonical.Replace("1000.00", "1.0"), canonical.Replace("1000.00", "1e2"), canonical.Replace("Vehicle", "vehicle"),
            canonical.Replace("2028-04-30", "2028-02-30"), canonical.Replace("2028-04-30", "0001-01-01"),
            canonical.Replace("Car", "\\u0000"), canonical.Replace("Car", new string('a', 81)), canonical.Replace("Car", "\\uD800"),
            canonical[..^1] + ",\"userId\":\"sentinel-private\"}", canonical[..^1] + ",\"version\":\"9\"}", "{" })
        {
            using var bad = await Send(owner, HttpMethod.Post, Root, input, 400);
            Assert.DoesNotContain("sentinel-private", await bad.Content.ReadAsStringAsync());
        }

        using var zeroId = await Send(owner, HttpMethod.Post, Root, Goal(Guid.Empty), 400);
        using var missingFields = await Send(owner, HttpMethod.Post, Root, new { }, 400);
        using var oversized = await Send(owner, HttpMethod.Post, Root, new string(' ', 8193), 413);
        using var maxUnicode = await Send(owner, HttpMethod.Post, Root, Goal(Guid.NewGuid(), "1000000.00",
            string.Concat(Enumerable.Repeat("💡", 80))), 201);
        var url = maxUnicode.Headers.Location!.PathAndQuery;
        using var unsupportedZone = await Send(owner, HttpMethod.Get, url + "?timeZone=Eastern%20Standard%20Time", null, 400);
        using var blankZone = await Send(owner, HttpMethod.Get, url + "?timeZone=", null, 400);
        using var numericZone = await Send(owner, HttpMethod.Get, url + "?timeZone=%2B02:00", null, 400);
        using var noVersion = await Send(owner, HttpMethod.Delete, url, null, 428);
        foreach (var version in new[] { "*", "W/\"1\"", "\"01\"", "\"0\"", "\"9223372036854775808\"", "\"1\", \"2\"", "1" })
        {
            using var bad = await Send(owner, HttpMethod.Delete, url, null, 400, version, rawVersion: true);
            Assert.Equal("invalid_precondition", S(await Json(bad), "code"));
        }
        using var missingBeforeVersion = await Send(owner, HttpMethod.Delete, Root + $"/{Guid.NewGuid()}", null, 404);
        // Goal DTO and precondition coverage can consume a full owner write window before contribution validation.
        using var contributor = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "contribution-validation"));
        using var contributionFixture = await Send(contributor, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 201);
        var contributionGoal = contributionFixture.Headers.Location!.PathAndQuery;
        using var future = await Send(contributor, HttpMethod.Post, contributionGoal + "/contributions?timeZone=America/New_York",
            Contribution(Guid.NewGuid(), "100000.00", "2028-03-01"), 400, "1");
        Assert.Equal("invalid_contribution_date", S(await Json(future), "code"));
        using var amount = await Send(contributor, HttpMethod.Post, contributionGoal + "/contributions", Contribution(Guid.NewGuid(), "100000.01"), 400, "1");
        using var valid = await Send(contributor, HttpMethod.Post, contributionGoal + "/contributions?timeZone=Asia/Tokyo",
            Contribution(Guid.NewGuid(), "100000.00", "2028-03-01"), 201, "1");
        Assert.Equal("100000.00", S((await Json(valid)).GetProperty("goal"), "savedAmount"));
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task PaginationUsesStableDateUuidOrderAndInvalidatesChangedHistory()
    {
        await using var app = await StartAsync();
        using var client = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "pages"));
        using var created = await Send(client, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 201);
        var goal = created.Headers.Location!.PathAndQuery;
        using var another = await Send(client, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 201);
        var history = goal + "/contributions?pageSize=1";
        var entries = new List<(string Date, string Id)>();
        for (var index = 1; index <= 4; index++)
        {
            var date = index == 4 ? "2028-02-29" : "2028-02-28";
            using var added = await Send(client, HttpMethod.Post, goal + "/contributions", Contribution(Guid.NewGuid(), "1.00", date), 201, $"{index}");
            entries.Add((date, S((await Json(added)).GetProperty("contribution"), "id")!));
        }

        string? cursor = null;
        string? firstCursor = null;
        foreach (var (_, id) in entries.OrderByDescending(row => row.Date).ThenByDescending(row => row.Id, StringComparer.Ordinal))
        {
            using var response = await Send(client, HttpMethod.Get, history + (cursor is null ? "" : "&cursor=" + cursor), null, 200);
            var page = await Json(response);
            Assert.Equal(id, S(Assert.Single(page.GetProperty("items").EnumerateArray()), "id"));
            Assert.Equal("5", S(page, "goalVersion"));
            cursor = S(page, "nextCursor");
            firstCursor ??= cursor;
        }
        Assert.Null(cursor);
        using var bad = await Send(client, HttpMethod.Get, history + "&cursor=%25", null, 400);
        using var wrong = await Send(client, HttpMethod.Get, another.Headers.Location!.PathAndQuery +
            "/contributions?pageSize=1&cursor=" + firstCursor, null, 400);
        using var outOfRange = await Send(client, HttpMethod.Get, goal + "/contributions?pageSize=51", null, 400);
        using var update = await Send(client, HttpMethod.Put, goal, GoalEdit("11.00", "Car"), 200, "5");
        using var changed = await Send(client, HttpMethod.Get, history + "&cursor=" + firstCursor, null, 409);
        Assert.Equal("history_changed", S(await Json(changed), "code"));
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task CalendarAndQueryCountsUseTheRealPostgresProvider()
    {
        var statements = new GoalQueryCounter();
        await using var app = await StartAsync(statements);
        using var client = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "calendar"));
        using var created = await Send(client, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 201);
        var url = created.Headers.Location!.PathAndQuery;

        foreach (var (zone, day) in new[] { ("UTC", "2028-03-01"), ("Europe/Sofia", "2028-03-01"),
            ("Asia/Tokyo", "2028-03-01"), ("America/New_York", "2028-02-29") })
        {
            using var item = await Send(client, HttpMethod.Get, url + "?timeZone=" + zone, null, 200);
            Assert.Equal(day, S(await Json(item), "asOfDate"));
        }
        for (var index = 0; index < 3; index++)
        {
            using var added = await Send(client, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 201);
            using var contribution = await Send(client, HttpMethod.Post, added.Headers.Location!.PathAndQuery +
                "/contributions", Contribution(Guid.NewGuid()), 201, "1");
        }
        statements.Reset();
        using var list = await Send(client, HttpMethod.Get, Root, null, 200);
        Assert.Equal(4, (await Json(list)).GetProperty("items").GetArrayLength());
        Assert.Equal(1, statements.GoalReads);
        statements.Reset();
        using var summary = await Send(client, HttpMethod.Get, Root + "/dashboard-summary", null, 200);
        Assert.Equal(1, statements.GoalReads);
    }

    [GoalsPostgresTheory]
    [InlineData("2028-02-29T22:30:00Z", "Europe/Sofia", "2028-03-01")]
    [InlineData("2028-02-29T22:30:00Z", "UTC", "2028-02-29")]
    [InlineData("2026-03-08T07:00:00Z", "America/New_York", "2026-03-08")]
    [InlineData("2026-11-01T05:30:00Z", "America/New_York", "2026-11-01")]
    [InlineData("2026-11-01T06:30:00Z", "America/New_York", "2026-11-01")]
    [InlineData("2026-03-29T01:00:00Z", "Europe/Sofia", "2026-03-29")]
    [InlineData("2026-03-29T01:00:00Z", "America/New_York", "2026-03-28")]
    public async Task CalendarBoundariesAreIndependentOfClockHour(string instant, string zone, string day)
    {
        await using var app = await StartAsync(now: DateTimeOffset.Parse(instant, System.Globalization.CultureInfo.InvariantCulture));
        using var owner = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "clock"));
        using var created = await Send(owner, HttpMethod.Post, Root + "?timeZone=" + zone, Goal(Guid.NewGuid()), 201);
        var goal = await Json(created);
        Assert.Equal(day, S(goal, "asOfDate"));
        Assert.Equal(DateTimeOffset.Parse(instant, System.Globalization.CultureInfo.InvariantCulture),
            goal.GetProperty("createdAtUtc").GetDateTimeOffset());
    }

    internal static string Connection(string prefix)
    {
        var port = ushort.Parse(Environment.GetEnvironmentVariable("BETAWARE_TEST_POSTGRES_PORT")!);
        return new NpgsqlConnectionStringBuilder
        {
            Host = "127.0.0.1", Port = port, Database = $"betaware_{prefix}_{Guid.NewGuid():N}",
            Username = "postgres", SslMode = SslMode.Disable, Pooling = false
        }.ConnectionString;
    }

    private static async Task<WebApplication> StartAsync(GoalQueryCounter? interceptor = null, DateTimeOffset? now = null)
    {
        var connection = Connection("goals");
        var app = await AccountLockoutTests.StartAsync(builder =>
        {
            builder.Services.RemoveAll<IUserStore<AppUser>>();
            builder.Configuration["ConnectionStrings:DefaultConnection"] = connection;
            builder.Configuration["Cors:AllowedOrigins:0"] = Origin;
            builder.Services.AddSingleton<TimeProvider>(new FixedClock(now ?? Now));
            if (interceptor is not null)
                builder.Services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(interceptor));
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

    private static object Goal(Guid requestId, string target = "1000.00", string name = "Car") =>
        new { requestId, name, category = "Vehicle", targetAmount = target, targetDate = "2028-04-30" };
    private static object GoalEdit(string target, string name) =>
        new { name, category = "Vehicle", targetAmount = target, targetDate = "2028-04-30" };
    private static object Contribution(Guid requestId, string amount = "20.00", string day = "2028-02-29") =>
        new { requestId, amount, contributionDate = day, note = "Local record" };
    private static object ContributionEdit(string amount) =>
        new { amount, contributionDate = "2028-02-29", note = "Local record" };

    private static async Task<HttpResponseMessage> Send(HttpClient client, HttpMethod method, string url, object? body,
        int? expected, string? version = null, bool rawVersion = false)
    {
        using var request = new HttpRequestMessage(method, url);
        if (body is not null)
            request.Content = body is string raw ? new StringContent(raw, Encoding.UTF8, "application/json") : JsonContent.Create(body);
        if (version is not null)
            request.Headers.TryAddWithoutValidation("If-Match", rawVersion ? version : $"\"{version}\"");

        var response = await client.SendAsync(request);
        if (expected is not null && (int)response.StatusCode != expected)
        {
            response.Dispose();
            Assert.Fail($"{method} {url} expected {expected}, received {(int)response.StatusCode}.");
        }
        return response;
    }

    private static async Task<HttpResponseMessage> Preflight(HttpClient client, string path, string method, string origin)
    {
        using var request = new HttpRequestMessage(HttpMethod.Options, path);
        request.Headers.Add("Origin", origin);
        request.Headers.Add("Access-Control-Request-Method", method);
        request.Headers.Add("Access-Control-Request-Headers", "authorization,content-type,if-match");
        return await client.SendAsync(request);
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response) =>
        await response.Content.ReadFromJsonAsync<JsonElement>();
    private static string? S(JsonElement value, string key) => value.GetProperty(key).GetString();

    public sealed class GoalsPostgresTheoryAttribute : TheoryAttribute
    {
        public GoalsPostgresTheoryAttribute()
        {
            if (!ushort.TryParse(Environment.GetEnvironmentVariable("BETAWARE_TEST_POSTGRES_PORT"), out var port) || port == 0)
                Skip = "A disposable PostgreSQL instance is required.";
        }
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private sealed class GoalQueryCounter : DbCommandInterceptor
    {
        private int reads;
        private int transactionReads;
        internal int GoalReads => reads;
        internal int TransactionReads => transactionReads;
        internal void Reset()
        {
            Interlocked.Exchange(ref reads, 0);
            Interlocked.Exchange(ref transactionReads, 0);
        }

        public override ValueTask<InterceptionResult<System.Data.Common.DbDataReader>> ReaderExecutingAsync(
            System.Data.Common.DbCommand command, CommandEventData eventData, InterceptionResult<System.Data.Common.DbDataReader> result,
            CancellationToken cancellationToken = default)
        {
            if (command.CommandText.StartsWith("SELECT", StringComparison.Ordinal) &&
                (command.CommandText.Contains("\"FinancialGoals\"", StringComparison.Ordinal) ||
                 command.CommandText.Contains("\"GoalContributions\"", StringComparison.Ordinal)))
                Interlocked.Increment(ref reads);
            if (command.CommandText.StartsWith("SELECT", StringComparison.Ordinal) &&
                command.CommandText.Contains("\"GamblingTransactions\"", StringComparison.Ordinal))
                Interlocked.Increment(ref transactionReads);
            return base.ReaderExecutingAsync(command, eventData, result, cancellationToken);
        }
    }
}
