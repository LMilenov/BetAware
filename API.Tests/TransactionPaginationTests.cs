using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using API.Data;
using API.Entities;
using API.Enums;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace API.Tests;

public class TransactionPaginationTests
{
    private const string Url = "/api/transactions/page";

    [InvestmentAllocationTests.PostgresFact]
    public async Task TraversesTiesAndHistoricalDatesInBothDirectionsWithIsolatedCursors()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "pagination@example.test");
        var other = await TransactionValidationTests.CreateUserAsync(app, "other-pagination@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        using var otherClient = await TransactionValidationTests.SignInAsync(app, other);
        using var anonymous = app.GetTestClient();
        using var unauthorized = await anonymous.GetAsync(Url);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);
        Assert.Empty((await Read(client)).GetProperty("items").EnumerateArray());

        var date = new DateTime(2024, 2, 29, 12, 0, 0, DateTimeKind.Utc);
        var rows = Enumerable.Range(1, 41).Select(_ => Row(user.Id, date)).ToArray();
        rows[0].TransactionDate = DateTime.MinValue;
        rows[^1].TransactionDate = DateTime.MaxValue;
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            database.AddRange(rows);
            database.Add(Row(other.Id, date));
            await database.SaveChangesAsync();
        }

        using var firstResponse = await client.GetAsync(Url);
        Assert.True(firstResponse.Headers.CacheControl?.NoStore);
        var first = await firstResponse.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(20, first.GetProperty("pageSize").GetInt32());
        Assert.Null(Cursor(first, "previousCursor"));
        var next = Cursor(first, "nextCursor")!;
        var second = await Read(client, "?cursor=" + next);
        var third = await Read(client, "?cursor=" + Cursor(second, "nextCursor"));
        Assert.Null(Cursor(third, "nextCursor"));
        Assert.Single(Ids(third));
        Assert.Equal(rows.OrderByDescending(x => x.TransactionDate).ThenByDescending(x => x.Id).Select(x => x.Id),
            Ids(first).Concat(Ids(second)).Concat(Ids(third)));
        Assert.Equal(Ids(second), Ids(await Read(client, "?cursor=" + Cursor(third, "previousCursor"))));
        Assert.Equal(Ids(first), Ids(await Read(client, "?cursor=" + Cursor(second, "previousCursor"))));
        Assert.Equal("EUR", first.GetProperty("items")[0].GetProperty("currency").GetString());
        Assert.Equal(JsonValueKind.Null, first.GetProperty("items")[0].GetProperty("transactionDay").ValueKind);

        foreach (var suffix in new[] { "?cursor=!", "?cursor=", "?pageSize=21", "?pageSize=101",
                     $"?cursor={next}&pageSize=50", $"?cursor={next}&category=Casino", "?category=1" })
        {
            using var invalid = await client.GetAsync(Url + suffix);
            Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        }
        using var crossUser = await otherClient.GetAsync(Url + "?cursor=" + next);
        Assert.Equal(HttpStatusCode.BadRequest, crossUser.StatusCode);
        Assert.Single(Ids(await Read(otherClient)));
        var filtered = await Read(client, "?startDate=2024-02-29&endDate=2024-02-29&category=casino&pageSize=50");
        Assert.Equal(39, Ids(filtered).Length);
        Assert.Equal(50, filtered.GetProperty("pageSize").GetInt32());
        Assert.Equal(41, Ids(await Read(client, "?pageSize=100")).Length);
        var legacy = await client.GetFromJsonAsync<JsonElement>("/api/transactions");
        Assert.Equal(41, legacy.GetArrayLength());

        using var inserted = await client.PostAsJsonAsync("/api/transactions",
            new { amount = 5, type = "Loss", category = "Casino", transactionDate = "2024-03-01" });
        inserted.EnsureSuccessStatusCode();
        using var deleted = await client.DeleteAsync($"/api/transactions/{Ids(first)[^1]}");
        deleted.EnsureSuccessStatusCode();
        Assert.Equal(Ids(second), Ids(await Read(client, "?cursor=" + next)));

        using var lastDeleted = await client.DeleteAsync($"/api/transactions/{Ids(third)[0]}");
        lastDeleted.EnsureSuccessStatusCode();
        var empty = await Read(client, "?cursor=" + Cursor(second, "nextCursor"));
        Assert.Empty(Ids(empty));
        Assert.Null(Cursor(empty, "previousCursor"));
        Assert.Null(Cursor(empty, "nextCursor"));
        var exactlyFull = await Read(client, "?cursor=" + next);
        Assert.Equal(20, Ids(exactlyFull).Length);
        Assert.Null(Cursor(exactlyFull, "nextCursor"));

        var editId = Ids(second)[0];
        using var updated = await client.PutAsJsonAsync($"/api/transactions/{editId}",
            new { amount = 11, type = "Loss", category = "Casino", transactionDate = "2024-03-02" });
        updated.EnsureSuccessStatusCode();
        Assert.DoesNotContain(editId, Ids(await Read(client, "?cursor=" + next)));

    }

    private static GamblingTransaction Row(string userId, DateTime date) => new()
    {
        UserId = userId, TransactionDate = date, CreatedAt = DateTime.UtcNow,
        Amount = 10m, Category = GamblingCategory.Casino, Type = TransactionType.Loss
    };

    private static Task<JsonElement> Read(HttpClient client, string query = "") =>
        client.GetFromJsonAsync<JsonElement>(Url + query);

    private static string? Cursor(JsonElement page, string name) => page.GetProperty(name).GetString();

    private static int[] Ids(JsonElement page) =>
        page.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("id").GetInt32()).ToArray();
}
