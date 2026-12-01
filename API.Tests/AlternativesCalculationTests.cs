using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using API.Data;
using API.Entities;
using API.Entities.Alternatives;
using API.Enums;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace API.Tests;

public class AlternativesCalculationTests
{
    private const string Url = "/api/alternatives";

    [InvestmentAllocationTests.PostgresFact]
    public async Task CalculatesExactAndFractionalRemaindersWithExistingContract()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "catalog-calculations@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        var exact = Item("Exact", 25m);
        await AddDataAsync(app, [Transaction(user, 100m)], [exact, Item("Remainder", 12.30m), Item("Too expensive", 101m)]);

        var items = await ReadCatalogAsync(client);
        var result = items["Exact"];
        Assert.Equal(
            new[] { "category", "currency", "name", "percentageOfLoss", "price", "quantity", "remainingAmount", "totalCost" },
            result.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal).ToArray());
        Assert.Equal("EUR", result.GetProperty("currency").GetString());
        AssertCalculation(result, 4, 100m, 0m, 100m);
        AssertCalculation(items["Remainder"], 8, 98.40m, 1.60m, 98.40m);
        AssertCalculation(items["Too expensive"], 0, 0m, 100m, 0m);

        var detail = await client.GetFromJsonAsync<JsonElement>($"{Url}/{exact.Id}");
        AssertCalculation(detail, 1, 25m, 0m, 0m);
        var filtered = await ReadCatalogAsync(client, "?category=TEST&search=rem&maxPrice=13");
        Assert.Equal("Remainder", Assert.Single(filtered).Key);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task IsolatesUsersIgnoresNegativeHistoryAndKeepsZeroLossesAndEmptyCatalogDistinct()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var first = await TransactionValidationTests.CreateUserAsync(app, "catalog-first@example.test");
        var second = await TransactionValidationTests.CreateUserAsync(app, "catalog-second@example.test");
        using var firstClient = await TransactionValidationTests.SignInAsync(app, first);
        using var secondClient = await TransactionValidationTests.SignInAsync(app, second);
        using var anonymous = app.GetTestClient();
        using var unauthorized = await anonymous.GetAsync(Url);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);
        Assert.Empty(await ReadCatalogAsync(firstClient));

        var inactive = Item("Inactive", 1m);
        inactive.IsActive = false;
        var incompatible = Item("USD price", 1m);
        incompatible.Currency = "USD";
        var compatible = Item("EUR price", 10m);
        compatible.Currency = " eur ";
        await AddDataAsync(app,
            [Transaction(first, 30), Transaction(first, -999), Transaction(first, 100, TransactionType.Win),
             Transaction(second, -20), Transaction(second, 0), Transaction(second, 100, TransactionType.Win)],
            [compatible, incompatible, inactive]);

        var firstResult = Assert.Single(await ReadCatalogAsync(firstClient));
        var secondResult = Assert.Single(await ReadCatalogAsync(secondClient));
        Assert.Equal("EUR price", firstResult.Key);
        Assert.Equal("EUR price", secondResult.Key);
        AssertCalculation(firstResult.Value, 3, 30m, 0m, 100m);
        AssertCalculation(secondResult.Value, 0, 0m, 0m, 0m);
        using var forbidden = await firstClient.DeleteAsync($"{Url}/{compatible.Id}");
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task KeepsMaximumRepresentableQuantityAndOmitsOverflowingOrInvalidPrices()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "catalog-integer-boundary@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        var zero = Item("Zero", 0m);
        await AddDataAsync(app, [Transaction(user, int.MaxValue + 0.99m)],
            [Item("At max", 1m), Item("Below max", 2m), Item("Integer overflow", 0.99m),
             Item("Decimal division overflow", 0.0000000000000000000000000001m), zero, Item("Negative", -1m)]);

        // These historical values cannot be read as positive .NET decimal prices.
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await database.Database.ExecuteSqlRawAsync("""
                INSERT INTO "Alternatives" ("Name", "Category", "Price", "Currency", "IsActive") VALUES
                ('Above decimal', 'Test', 79228162514264337593543950336, 'EUR', TRUE),
                ('Below decimal', 'Test', 0.00000000000000000000000000001, 'EUR', TRUE),
                ('Too precise', 'Test', 1.123456789012345678901234567891, 'EUR', TRUE),
                ('Not a number', 'Test', 'NaN'::numeric, 'EUR', TRUE);
                """);
        }

        var items = await ReadCatalogAsync(client);
        Assert.Equal(2, items.Count);
        AssertCalculation(items["At max"], int.MaxValue, int.MaxValue, 0.99m, 100m);
        AssertCalculation(items["Below max"], int.MaxValue / 2, int.MaxValue - 1m, 1.99m, 100m);
        using var invalidDetail = await client.GetAsync($"{Url}/{zero.Id}");
        Assert.Equal(HttpStatusCode.NotFound, invalidDetail.StatusCode);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task DoesNotRoundUpTheQuantityNearADecimalBoundary()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "catalog-decimal-boundary@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        const decimal price = 30000000000000000000m;
        const decimal budget = 64424509439999999999999999999m;
        await AddDataAsync(app, [Transaction(user, budget)], [Item("Boundary", price)]);

        var result = Assert.Single(await ReadCatalogAsync(client)).Value;
        AssertCalculation(result, int.MaxValue, 64424509410000000000000000000m, price - 1m, 100m);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task HandlesMaxDecimalBudgetAndReportsAggregateOverflowWithoutChangingOtherUsersResults()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var first = await TransactionValidationTests.CreateUserAsync(app, "catalog-decimal-max@example.test");
        var second = await TransactionValidationTests.CreateUserAsync(app, "catalog-decimal-normal@example.test");
        using var firstClient = await TransactionValidationTests.SignInAsync(app, first);
        using var secondClient = await TransactionValidationTests.SignInAsync(app, second);
        await AddDataAsync(app, [Transaction(first, decimal.MaxValue), Transaction(second, 5m)],
            [Item("Max price", decimal.MaxValue)]);

        AssertCalculation(Assert.Single(await ReadCatalogAsync(firstClient)).Value, 1, decimal.MaxValue, 0m, 100m);

        await AddDataAsync(app, [Transaction(first, 1m)], []);
        using var overflow = await firstClient.GetAsync(Url);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, overflow.StatusCode);
        Assert.Equal("application/problem+json", overflow.Content.Headers.ContentType?.MediaType);
        var problem = await overflow.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Recorded losses exceed the supported calculation range.", problem.GetProperty("title").GetString());
        AssertCalculation(Assert.Single(await ReadCatalogAsync(secondClient)).Value, 0, 0m, 5m, 0m);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task OmitsAnItemWhenExactCostCannotBeRepresented()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "catalog-cost-boundary@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        const decimal budget = 800000000000000000001m;
        await AddDataAsync(app, [Transaction(user, budget)],
            [Item("Unrepresentable cost", 100000000000000000000.00000001m), Item("Budget price", budget)]);

        var valid = Assert.Single(await ReadCatalogAsync(client));
        Assert.Equal("Budget price", valid.Key);
        AssertCalculation(valid.Value, 1, budget, 0m, 100m);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task ReportsNonFiniteHistoricalLossAsUncalculable()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "catalog-nonfinite@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        var transaction = Transaction(user, 10m);
        await AddDataAsync(app, [transaction], [Item("Example", 1m)]);

        await using var scope = app.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await database.Database.ExecuteSqlInterpolatedAsync(
            $"""UPDATE "GamblingTransactions" SET "Amount" = 'NaN'::numeric WHERE "Id" = {transaction.Id}""");

        using var response = await client.GetAsync(Url);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
    }

    private static async Task<Dictionary<string, JsonElement>> ReadCatalogAsync(HttpClient client, string query = "")
    {
        var items = await client.GetFromJsonAsync<JsonElement[]>(Url + query);
        return items!.ToDictionary(item => item.GetProperty("name").GetString()!);
    }

    private static void AssertCalculation(JsonElement result, int quantity, decimal cost, decimal remainder, decimal percentage)
    {
        Assert.Equal(quantity, result.GetProperty("quantity").GetInt32());
        Assert.Equal(cost, result.GetProperty("totalCost").GetDecimal());
        Assert.Equal(remainder, result.GetProperty("remainingAmount").GetDecimal());
        Assert.Equal(percentage, result.GetProperty("percentageOfLoss").GetDecimal());
    }

    private static Alternative Item(string name, decimal price) =>
        new() { Name = name, Category = "Test", Price = price };

    private static GamblingTransaction Transaction(AppUser user, decimal amount, TransactionType type = TransactionType.Loss) =>
        new()
        {
            UserId = user.Id, Amount = amount, Type = type, Category = GamblingCategory.Casino,
            TransactionDate = new DateTime(2024, 1, 1, 12, 0, 0, DateTimeKind.Utc),
            CreatedAt = new DateTime(2024, 1, 1, 12, 0, 0, DateTimeKind.Utc)
        };

    private static async Task AddDataAsync(WebApplication app, GamblingTransaction[] transactions, Alternative[] alternatives)
    {
        await using var scope = app.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.GamblingTransactions.AddRange(transactions);
        database.Alternatives.AddRange(alternatives);
        await database.SaveChangesAsync();
    }
}
