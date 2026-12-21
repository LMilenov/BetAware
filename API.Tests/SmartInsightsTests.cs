using System.Net;
using System.Net.Http.Json;
using API.Data;
using API.DTOs.SmartInsights;
using API.Entities;
using API.Enums;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace API.Tests;

public sealed partial class FinancialGoalsTests
{
    [InvestmentAllocationTests.PostgresFact]
    public async Task InsightsAggregateOwnerLeapMonthWeekendsAndActiveCorrectedContributions()
    {
        const string endpoint = "/api/smart-insights";
        var queries = new GoalQueryCounter();
        await using var app = await StartAsync(queries);
        var user = await CreateUser(app, "insights");
        var admin = await CreateUser(app, "insights-admin", admin: true);
        using var owner = await TransactionValidationTests.SignInAsync(app, user);
        using var other = await TransactionValidationTests.SignInAsync(app, admin);
        using var anonymous = app.GetTestClient();
        using var denied = await anonymous.GetAsync(endpoint);
        Assert.Equal(HttpStatusCode.Unauthorized, denied.StatusCode);
        Assert.True(denied.Headers.CacheControl?.NoStore);

        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var data = new[] {
                (user.Id, 1, 120m, TransactionType.Loss),
                (user.Id, 5, 80m, TransactionType.Loss),
                (user.Id, 6, 40m, TransactionType.Loss),
                (user.Id, 29, 100m, TransactionType.Win),
                (admin.Id, 5, 777m, TransactionType.Loss),
            };
            foreach (var (id, day, value, type) in data)
                db.GamblingTransactions.Add(new GamblingTransaction { UserId = id,
                    TransactionDate = new DateTime(2028, 2, day, 23, 0, 0, DateTimeKind.Utc),
                    CreatedAt = Now.UtcDateTime, Type = type, Amount = value, Category = GamblingCategory.Casino });
            db.GamblingTransactions.Add(new GamblingTransaction { UserId = user.Id,
                TransactionDate = new DateTime(2028, 3, 1, 0, 0, 0, DateTimeKind.Utc),
                CreatedAt = Now.UtcDateTime, Type = TransactionType.Loss, Amount = 999m, Category = GamblingCategory.Casino });
            await db.SaveChangesAsync();
        }

        using var goal = await Send(owner, HttpMethod.Post, Root, Goal(Guid.NewGuid(), "300.00", "Emergency"), 201);
        var url = goal.Headers.Location!.PathAndQuery;
        using var first = await Send(owner, HttpMethod.Post, url + "/contributions", Contribution(Guid.NewGuid(), "20.00"), 201, "1");
        using var second = await Send(owner, HttpMethod.Post, url + "/contributions", Contribution(Guid.NewGuid(), "10.00"), 201, "2");
        using var corrected = await Send(owner, HttpMethod.Put, first.Headers.Location!.PathAndQuery,
            ContributionEdit("30.01"), 200, "3");
        using var deleted = await Send(owner, HttpMethod.Delete, second.Headers.Location!.PathAndQuery, null, 200, "4");

        queries.Reset();
        using var request = new HttpRequestMessage(HttpMethod.Get, endpoint);
        request.Headers.Add("Origin", Origin);
        using var response = await owner.SendAsync(request);
        Assert.Equal(Origin, Assert.Single(response.Headers.GetValues("Access-Control-Allow-Origin")));
        Assert.Equal(3, queries.TransactionReads);
        Assert.Equal(2, queries.GoalReads);
        response.EnsureSuccessStatusCode();
        Assert.True(response.Headers.CacheControl?.NoStore);
        var result = (await response.Content.ReadFromJsonAsync<SmartInsightsData>())!;
        Assert.Equal(new DateOnly(2028, 3, 1), result.LatestRecordedDay);
        Assert.Equal(new InsightActivity("2028-02", "240.00", "100.00", "120.00", 4, 3, 4, 3, 0),
            Assert.Single(result.Activity));
        Assert.Equal(new InsightContributions("2028-02", "30.01", 1), Assert.Single(result.Contributions));
        Assert.Equal("269.99", result.FeaturedGoal!.RemainingAmount);
        Assert.Equal("11.67", result.Baseline.MonthlyBaseline);

        var foreign = (await other.GetFromJsonAsync<SmartInsightsData>(endpoint))!;
        Assert.Null(foreign.FeaturedGoal);
        Assert.Empty(foreign.Contributions);
        Assert.Equal("777.00", Assert.Single(foreign.Activity).GrossLosses);
        var differentZone = (await owner.GetFromJsonAsync<SmartInsightsData>(endpoint + "?timeZone=America%2FNew_York"))!;
        Assert.Equal(new DateOnly(2028, 2, 29), differentZone.AsOfDate);
        Assert.Empty(differentZone.Activity);
        using var invalidZone = await owner.GetAsync(endpoint + "?timeZone=Invalid%2FZone");
        Assert.Equal(HttpStatusCode.BadRequest, invalidZone.StatusCode);
    }
}
