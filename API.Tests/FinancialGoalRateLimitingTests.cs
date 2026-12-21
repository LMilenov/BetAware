using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using API.Data;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace API.Tests;

public sealed partial class FinancialGoalsTests
{
    [InvestmentAllocationTests.PostgresFact]
    public async Task FinancialReadsShareQuotaAcrossEndpointsTokensAndTabsButNotOwnersOrWrites()
    {
        await using var app = await StartAsync();
        var user = await CreateUser(app, "read-quota");
        using var owner = await TransactionValidationTests.SignInAsync(app, user);
        using var anotherToken = await TransactionValidationTests.SignInAsync(app, user);
        using var other = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "read-other"));
        using var created = await Send(owner, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 201);
        var goal = created.Headers.Location!.PathAndQuery;
        using var entry = await Send(owner, HttpMethod.Post, goal + "/contributions", Contribution(Guid.NewGuid()), 201, "1");
        var reads = new[] { Root, goal, Root + "/dashboard-summary", goal + "/contributions",
            entry.Headers.Location!.PathAndQuery, "/api/what-if/historical-baseline", "/api/smart-insights" };

        for (var index = 0; index < 60; index++)
        {
            using var accepted = await Send(index % 2 == 0 ? owner : anotherToken, HttpMethod.Get,
                reads[index % reads.Length], null, 200);
        }
        foreach (var endpoint in reads)
        {
            using var rejected = await Send(anotherToken, HttpMethod.Get, endpoint + "?ownerId=unrelated", null, 429);
        }
        using var write = await Send(anotherToken, HttpMethod.Put, goal, GoalEdit("650.00", "Car"), 200, "2");
        using var independent = await Send(other, HttpMethod.Get, Root, null, 200);
        using var ordinary = await Send(owner, HttpMethod.Get, "/api/transactions", null, 200);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task FinancialWritesShareQuotaAndRejectedCreationLeavesNoRows()
    {
        await using var app = await StartAsync();
        using var owner = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "write-quota"));
        using var other = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "write-other"));
        for (var cycle = 0; cycle < 5; cycle++)
        {
            using var created = await Send(owner, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 201);
            var goal = created.Headers.Location!.PathAndQuery;
            using var update = await Send(owner, HttpMethod.Put, goal, GoalEdit("500.00", "Changed"), 200, "1");
            using var createEntry = await Send(owner, HttpMethod.Post, goal + "/contributions", Contribution(Guid.NewGuid()), 201, "2");
            var entry = createEntry.Headers.Location!.PathAndQuery;
            using var editEntry = await Send(owner, HttpMethod.Put, entry, ContributionEdit("21.00"), 200, "3");
            using var removeEntry = await Send(owner, HttpMethod.Delete, entry, null, 200, "4");
            using var removeGoal = await Send(owner, HttpMethod.Delete, goal, null, 204, "5");
        }

        using var rejected = await Send(owner, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 429);
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.False(await db.FinancialGoals.AnyAsync());
        Assert.False(await db.GoalContributions.AnyAsync());
        using var list = await Send(owner, HttpMethod.Get, Root, null, 200);
        using var otherWrite = await Send(other, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 201);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task FinancialAuthenticationOwnershipCorsAndConcurrencyPreserveQuota()
    {
        await using var app = await StartAsync();
        using var owner = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "limited-owner"));
        using var admin = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "limited-admin", admin: true));
        using var anonymous = app.GetTestClient();
        using var invalid = app.GetTestClient();
        invalid.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "invalid-token");

        using var created = await Send(owner, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 201);
        var goal = created.Headers.Location!.PathAndQuery;
        using var foreign = await Send(admin, HttpMethod.Get, goal, null, 404);

        var statuses = new List<int>();
        // Fixed-size batches keep the database fixture bounded while exercising concurrent admission.
        for (var batch = 0; batch < 8; batch++)
        {
            statuses.AddRange(await Task.WhenAll(Enumerable.Range(0, 8).Select(async _ =>
            {
                using var response = await Send(admin, HttpMethod.Get, Root, null, null);
                return (int)response.StatusCode;
            })));
        }

        Assert.Equal(59, statuses.Count(status => status == 200));
        Assert.Equal(5, statuses.Count(status => status == 429));
        using var unauthenticated = await Send(anonymous, HttpMethod.Get, goal, null, 401);
        using var badToken = await Send(invalid, HttpMethod.Get, goal, null, 401);
        using var preflight = await Preflight(anonymous, Root, "GET", Origin);
        Assert.Equal(HttpStatusCode.NoContent, preflight.StatusCode);
        using var crossOrigin = new HttpRequestMessage(HttpMethod.Get, goal);
        crossOrigin.Headers.Add("Origin", Origin);
        using var rejected = await admin.SendAsync(crossOrigin);
        Assert.Equal(429, (int)rejected.StatusCode);
        Assert.Equal(Origin, Assert.Single(rejected.Headers.GetValues("Access-Control-Allow-Origin")));
        Assert.Contains("Retry-After", Assert.Single(rejected.Headers.GetValues("Access-Control-Expose-Headers")));
        Assert.True(rejected.Headers.CacheControl?.NoStore);
        Assert.Equal("application/problem+json", rejected.Content.Headers.ContentType?.MediaType);
        Assert.Equal(429, (await Json(rejected)).GetProperty("status").GetInt32());
        if (rejected.Headers.RetryAfter?.Delta is { } retry)
            Assert.InRange(retry.TotalSeconds, 1, 60);

        using var independent = await Send(owner, HttpMethod.Get, goal, null, 200);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task FinancialQuotaReplenishesOnTheActualSlidingWindow()
    {
        await using var app = await StartAsync();
        using var owner = await TransactionValidationTests.SignInAsync(app, await CreateUser(app, "window-quota"));
        var started = Stopwatch.StartNew();
        for (var index = 0; index < 60; index++)
        {
            using var admitted = await Send(owner, HttpMethod.Get, Root, null, 200);
        }
        using var rejected = await Send(owner, HttpMethod.Get, Root, null, 429);

        // The production limiter uses Stopwatch, independent of the application's injected calendar clock.
        while (started.Elapsed < TimeSpan.FromSeconds(75))
        {
            await Task.Delay(TimeSpan.FromSeconds(1));
            using var probe = await Send(owner, HttpMethod.Get, Root, null, null);
            if (probe.StatusCode == HttpStatusCode.OK)
            {
                // Initial admission is recycled when the first ten-second segment leaves the window.
                Assert.True(started.Elapsed >= TimeSpan.FromSeconds(50));
                return;
            }
            Assert.Equal(429, (int)probe.StatusCode);
        }
        Assert.Fail("The financial read quota did not replenish within the sliding window.");
    }
}
