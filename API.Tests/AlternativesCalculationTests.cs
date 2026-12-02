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
    private const string CatalogUrl = Url + "/catalog";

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
            new[] { "category", "currency", "description", "id", "imageUrl", "name", "percentageOfLoss", "presentation", "price", "quantity", "remainingAmount", "totalCost" },
            result.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal).ToArray());
        Assert.Equal("EUR", result.GetProperty("currency").GetString());
        Assert.Equal(exact.Id, result.GetProperty("id").GetInt32());
        Assert.Equal(JsonValueKind.Null, result.GetProperty("description").ValueKind);
        Assert.Equal(JsonValueKind.Null, result.GetProperty("imageUrl").ValueKind);
        AssertCalculation(result, 4, 100m, 0m, 100m);
        AssertCalculation(items["Remainder"], 8, 98.40m, 1.60m, 98.40m);
        AssertCalculation(items["Too expensive"], 0, 0m, 100m, 0m);

        var detail = await client.GetFromJsonAsync<JsonElement>($"{Url}/{exact.Id}");
        AssertCalculation(detail, 1, 25m, 0m, 0m);
        var filtered = await ReadCatalogAsync(client, "?category=TEST&search=rem&maxPrice=13");
        Assert.Equal("Remainder", Assert.Single(filtered).Key);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task CatalogReturnsAnAuthenticatedLossTotalEvenWithoutItems()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "catalog-empty@example.test");
        var other = await TransactionValidationTests.CreateUserAsync(app, "catalog-other@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        using var otherClient = await TransactionValidationTests.SignInAsync(app, other);
        using var anonymous = app.GetTestClient();
        using var unauthorized = await anonymous.GetAsync(CatalogUrl);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);
        await AddDataAsync(app, [Transaction(user, 35.25m), Transaction(user, -40m), Transaction(other, 50m)], []);

        using var response = await client.GetAsync(CatalogUrl);
        response.EnsureSuccessStatusCode();
        Assert.True(response.Headers.CacheControl?.NoStore);
        var catalog = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(new[] { "currency", "items", "totalLost", "totalLostDisplay" },
            catalog.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal).ToArray());
        Assert.Equal("EUR", catalog.GetProperty("currency").GetString());
        Assert.Equal(35.25m, catalog.GetProperty("totalLost").GetDecimal());
        Assert.Empty(catalog.GetProperty("items").EnumerateArray());
        var otherCatalog = await otherClient.GetFromJsonAsync<JsonElement>(CatalogUrl);
        Assert.Equal(50m, otherCatalog.GetProperty("totalLost").GetDecimal());
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task CatalogUsesItsReturnedLossTotalAndStableMetadataWithExistingFilters()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "catalog-contract@example.test");
        var second = await TransactionValidationTests.CreateUserAsync(app, "catalog-contract-zero@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        using var secondClient = await TransactionValidationTests.SignInAsync(app, second);
        var match = Item("Learning example", 20m);
        match.Currency = " eur ";
        match.Description = "An illustrative lesson.";
        match.ImageUrl = "https://example.test/lesson.png";
        var inactive = Item("Learning inactive", 20m);
        inactive.IsActive = false;
        var incompatible = Item("Learning USD", 20m);
        incompatible.Currency = "USD";
        var otherCategory = Item("Learning other category", 20m);
        otherCategory.Category = "Other";
        await AddDataAsync(app, [Transaction(user, 65m), Transaction(user, 90m, TransactionType.Win)],
            [match, inactive, incompatible, Item("Learning pricey", 25m), otherCategory, Item("Unmatched name", 20m),
             Item("Learning invalid", 0m)]);
        const string query = "?category=TEST&search=Learning&maxPrice=20";

        var catalog = await client.GetFromJsonAsync<JsonElement>(CatalogUrl + query);
        var item = Assert.Single(catalog.GetProperty("items").EnumerateArray());
        var totalLost = catalog.GetProperty("totalLost").GetDecimal();
        Assert.Equal(65m, totalLost);
        Assert.Equal(match.Id, item.GetProperty("id").GetInt32());
        Assert.Equal(match.Description, item.GetProperty("description").GetString());
        Assert.Equal(match.ImageUrl, item.GetProperty("imageUrl").GetString());
        Assert.Equal("EUR", item.GetProperty("currency").GetString());
        AssertCalculation(item, 3, 60m, totalLost - 60m, 92.31m);

        var legacy = Assert.Single(await ReadCatalogAsync(client, query)).Value;
        Assert.Equal(match.Id, legacy.GetProperty("id").GetInt32());
        AssertCalculation(legacy, 3, 60m, 5m, 92.31m);
        var detail = await client.GetFromJsonAsync<JsonElement>($"{Url}/{match.Id}");
        Assert.Equal(match.Id, detail.GetProperty("id").GetInt32());
        Assert.Equal(match.Description, detail.GetProperty("description").GetString());
        Assert.Equal(match.ImageUrl, detail.GetProperty("imageUrl").GetString());

        var noLosses = await secondClient.GetFromJsonAsync<JsonElement>(CatalogUrl + query);
        Assert.Equal(0m, noLosses.GetProperty("totalLost").GetDecimal());
        AssertCalculation(Assert.Single(noLosses.GetProperty("items").EnumerateArray()), 0, 0m, 0m, 0m);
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
        var catalog = await client.GetFromJsonAsync<JsonElement>(CatalogUrl);
        Assert.Equal(int.MaxValue + 0.99m, catalog.GetProperty("totalLost").GetDecimal());
        var catalogItems = catalog.GetProperty("items");
        Assert.Equal(2, catalogItems.GetArrayLength());
        var atMax = Assert.Single(catalogItems.EnumerateArray(), item => item.GetProperty("name").GetString() == "At max");
        AssertCalculation(atMax, int.MaxValue, int.MaxValue, 0.99m, 100m);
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
        using var catalogOverflow = await firstClient.GetAsync(CatalogUrl);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, catalogOverflow.StatusCode);
        Assert.Equal("application/problem+json", catalogOverflow.Content.Headers.ContentType?.MediaType);
        var catalogProblem = await catalogOverflow.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(problem.GetProperty("title").GetString(), catalogProblem.GetProperty("title").GetString());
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

    [InvestmentAllocationTests.PostgresFact]
    public async Task CatalogMatchesWholeCentIntegerOracleForMultiplePrices()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "catalog-oracle@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        const int cents = 890123;
        var random = new Random(4103);
        var prices = Enumerable.Range(1, 100).Select(_ => random.Next(1, cents * 2)).ToArray();
        await AddDataAsync(app, [Transaction(user, cents / 100m)],
            prices.Select((price, i) => Item($"Example {i}", price / 100m)).ToArray());
        var catalog = await client.GetFromJsonAsync<JsonElement>(CatalogUrl);
        Assert.Equal(cents / 100m, catalog.GetProperty("totalLost").GetDecimal());
        var items = catalog.GetProperty("items").EnumerateArray().ToDictionary(x => x.GetProperty("name").GetString()!);
        Assert.Equal(prices.Length, items.Count);
        for (var i = 0; i < prices.Length; i++)
        {
            var remainder = cents % prices[i];
            var spent = cents - remainder;
            AssertCalculation(items[$"Example {i}"], cents / prices[i], spent / 100m,
                remainder / 100m, decimal.Round(100m * spent / cents, 2));
        }
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task MoneyPresentationKeepsExactDecimalAmountsAndMarksSubCentPrices()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "precision-catalog@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        await AddDataAsync(app, [Transaction(user, 9007199254740993.01m)],
            [Item("Large", 9007199254740993.01m), Item("Midpoint", 9007199254740992.015m)]);
        var catalog = await client.GetFromJsonAsync<JsonElement>(CatalogUrl);
        Assert.Equal(9007199254740993.01m, catalog.GetProperty("totalLost").GetDecimal());
        Assert.Equal("9,007,199,254,740,993.01", catalog.GetProperty("totalLostDisplay").GetString());
        var items = catalog.GetProperty("items").EnumerateArray().ToArray();
        var large = Assert.Single(items, x => x.GetProperty("name").GetString() == "Large");
        Assert.Equal("9,007,199,254,740,993.01", large.GetProperty("presentation").GetProperty("totalCost").GetString());
        var midpoint = Assert.Single(items, x => x.GetProperty("name").GetString() == "Midpoint");
        Assert.Equal("9,007,199,254,740,992.02", midpoint.GetProperty("presentation").GetProperty("price").GetString());
        Assert.Equal("1.00", midpoint.GetProperty("presentation").GetProperty("remainingAmount").GetString());

        var viewer = await TransactionValidationTests.CreateUserAsync(app, "subcent-catalog@example.test");
        using var viewerClient = await TransactionValidationTests.SignInAsync(app, viewer);
        await AddDataAsync(app, [Transaction(viewer, 0.01m)], [Item("Sub-cent", 0.004m)]);
        var subCent = (await ReadCatalogAsync(viewerClient))["Sub-cent"];
        Assert.Equal(0.004m, subCent.GetProperty("price").GetDecimal());
        Assert.Equal(2, subCent.GetProperty("quantity").GetInt32());
        Assert.True(subCent.GetProperty("presentation").GetProperty("priceBelowOneCent").GetBoolean());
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
