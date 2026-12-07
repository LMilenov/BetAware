using API.Security;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using API.Data;
using API.Entities;
using API.Entities.Alternatives;
using API.Entities.Investments;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;
using Xunit;

namespace API.Tests;

public class CurrencyConsistencyTests
{
    private const string TransactionsUrl = "/api/transactions";
    private const string AlternativesUrl = "/api/alternatives";
    private static readonly string?[] SupportedCurrencyInputs = [null, "\"EUR\"", "\"eur\"", "\"  eUr  \""];
    private static readonly string[] InvalidCurrencyInputs = ["null", "\"\"", "\"  \"", "\"EURO\"", "\"USD\"", "\"BGN\"", "123"];

    [InvestmentAllocationTests.PostgresFact]
    public async Task TransactionWritesValidateOptionalCurrencyAndReadsIdentifyEur()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "currency-transactions@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);

        foreach (var currency in SupportedCurrencyInputs)
        {
            using var create = await client.PostAsJsonAsync(TransactionsUrl, Transaction(currency));
            Assert.Equal(HttpStatusCode.OK, create.StatusCode);
        }

        var records = await client.GetFromJsonAsync<JsonElement>(TransactionsUrl);
        Assert.Equal(4, records.GetArrayLength());
        Assert.All(records.EnumerateArray(), record => Assert.Equal("EUR", record.GetProperty("currency").GetString()));
        var id = records[0].GetProperty("id").GetInt32();
        var url = $"{TransactionsUrl}/{id}";
        foreach (var currency in SupportedCurrencyInputs)
        {
            using var update = await client.PutAsJsonAsync(url, Transaction(currency, 100m));
            Assert.Equal(HttpStatusCode.OK, update.StatusCode);
        }

        var saved = await client.GetFromJsonAsync<JsonElement>(url);
        Assert.Equal("EUR", saved.GetProperty("currency").GetString());
        Assert.Equal(100m, saved.GetProperty("amount").GetDecimal());
        foreach (var currency in InvalidCurrencyInputs)
        {
            using var post = await client.PostAsJsonAsync(TransactionsUrl, Transaction(currency, 50m));
            using var put = await client.PutAsJsonAsync(url, Transaction(currency, 50m));
            await AssertCurrencyErrorAsync(post);
            await AssertCurrencyErrorAsync(put);
        }
        Assert.Equal(saved.GetRawText(), (await client.GetFromJsonAsync<JsonElement>(url)).GetRawText());
        Assert.Equal(4, (await client.GetFromJsonAsync<JsonElement>(TransactionsUrl)).GetArrayLength());

        const string period = "startDate=2024-02-29&endDate=2024-02-29";
        var dashboard = await client.GetFromJsonAsync<JsonElement>($"/api/dashboard?{period}");
        Assert.Equal("EUR", dashboard.GetProperty("currency").GetString());
        Assert.Equal(175m, dashboard.GetProperty("totalLost").GetDecimal());
        var monthly = await client.GetFromJsonAsync<JsonElement>("/api/dashboard/monthly?year=2024");
        Assert.All(monthly.EnumerateArray(), month => Assert.Equal("EUR", month.GetProperty("currency").GetString()));
        Assert.Equal(175m, monthly[1].GetProperty("totalLost").GetDecimal());
        var categories = await client.GetFromJsonAsync<JsonElement>($"/api/dashboard/categories?{period}");
        Assert.Equal("EUR", categories[0].GetProperty("currency").GetString());
        Assert.Equal(175m, categories[0].GetProperty("totalLost").GetDecimal());
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task InvestmentProjectionsKeepCurrenciesSeparateAndLeaveLegacyConfigurationIntact()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "currency-investments@example.test");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        int legacyId;
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var legacyEtf = await database.InvestmentScenarios.SingleAsync(row => row.Name == "Global ETF");
            legacyId = legacyEtf.Id;
            // Model a legacy lowercase row skipped by the case-sensitive Task 3.1 backfill.
            legacyEtf.Currency = "eur";
            legacyEtf.InvestmentIncrement = null;
            database.InvestmentScenarios.AddRange(
                Scenario("USD scenario", "USD"), Scenario("BGN scenario", "BGN"),
                Scenario("Blank scenario", ""), Scenario("Malformed scenario", "EURO"));
            await database.SaveChangesAsync();
            await InvestmentScenarioSeeder.SeedAsync(scope.ServiceProvider);
        }

        using var create = await client.PostAsJsonAsync(TransactionsUrl, Transaction(null, 137m));
        Assert.Equal(HttpStatusCode.OK, create.StatusCode);
        var dashboard = await client.GetFromJsonAsync<JsonElement>("/api/dashboard?startDate=2024-02-29&endDate=2024-02-29");
        Assert.Equal(1, dashboard.GetProperty("totalTransactions").GetInt32());
        Assert.Equal(137m, dashboard.GetProperty("totalLost").GetDecimal());
        Assert.Equal(-137m, dashboard.GetProperty("netResult").GetDecimal());
        var projections = await client.GetFromJsonAsync<JsonElement>("/api/investments/potential");
        Assert.Equal(projections.GetRawText(), dashboard.GetProperty("investmentPotential").GetRawText());
        Assert.Equal(8, projections.GetArrayLength());
        Assert.All(projections.EnumerateArray(), projection =>
            Assert.Equal("EUR", projection.GetProperty("budgetCurrency").GetString()));

        foreach (var (name, currency) in new[] { ("USD scenario", "USD"), ("BGN scenario", "BGN"),
            ("Blank scenario", ""), ("Malformed scenario", "EURO") })
        {
            var item = FindProjection(projections, name);
            Assert.Equal(currency, item.GetProperty("currency").GetString());
            Assert.False(item.GetProperty("isAvailable").GetBoolean());
            Assert.Equal(JsonValueKind.Null, item.GetProperty("presentation").ValueKind);
            Assert.Equal(0m, item.GetProperty("investedAmount").GetDecimal());
            Assert.Equal(0m, item.GetProperty("estimatedValue").GetDecimal());
        }
        var bonds = FindProjection(projections, "Government Bonds");
        Assert.True(bonds.GetProperty("isAvailable").GetBoolean());
        Assert.Equal((100m, 37m, 102.50m), (bonds.GetProperty("investedAmount").GetDecimal(),
            bonds.GetProperty("uninvestedAmount").GetDecimal(), bonds.GetProperty("estimatedValue").GetDecimal()));

        var legacy = FindProjection(projections, "Global ETF");
        Assert.True(legacy.GetProperty("isAvailable").GetBoolean());
        Assert.Equal(legacyId, legacy.GetProperty("investmentScenarioId").GetInt32());
        Assert.Equal("EUR", legacy.GetProperty("currency").GetString());
        Assert.Equal(JsonValueKind.Null, legacy.GetProperty("investmentIncrement").ValueKind);
        Assert.Equal(137m, legacy.GetProperty("investedAmount").GetDecimal());
        var detail = await client.GetFromJsonAsync<JsonElement>($"/api/investments/{legacyId}");
        Assert.Equal("EUR", detail.GetProperty("currency").GetString());
        Assert.Equal(JsonValueKind.Null, detail.GetProperty("investmentIncrement").ValueKind);

        await using var finalScope = app.Services.CreateAsyncScope();
        var finalDatabase = finalScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var unchanged = await finalDatabase.InvestmentScenarios.SingleAsync(row => row.Name == "Global ETF");
        Assert.Equal(legacyId, unchanged.Id);
        Assert.Equal("eur", unchanged.Currency);
        Assert.Null(unchanged.InvestmentIncrement);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task AlternativesRejectIncompatibleCurrenciesWithoutRelabelingExistingRecords()
    {
        await using var app = await TransactionValidationTests.StartAsync();
        var user = await TransactionValidationTests.CreateUserAsync(app, "currency-alternatives@example.test");
        using var consumer = await TransactionValidationTests.SignInAsync(app, user);
        using var anonymous = app.GetTestClient();
        using var admin = CreateAdminClient(app, user);
        using var transaction = await consumer.PostAsJsonAsync(TransactionsUrl, Transaction(null, 100m));
        Assert.Equal(HttpStatusCode.OK, transaction.StatusCode);

        var compatible = new Alternative { Name = "Legacy EUR", Category = "Test", Price = 25m, Currency = "\t eur " };
        var expensive = new Alternative { Name = "EUR above max", Category = "Test", Price = 50m };
        var usd = new Alternative { Name = "Legacy USD", Category = "Test", Price = 0.000000001m, Currency = "USD" };
        var bgn = new Alternative { Name = "Legacy BGN", Category = "Test", Price = 1m, Currency = "BGN" };
        var invalid = new Alternative { Name = "Legacy invalid", Category = "Test", Price = 1m, Currency = "" };
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            database.Alternatives.AddRange(compatible, expensive, usd, bgn, invalid);
            await database.SaveChangesAsync();
        }

        var listed = await consumer.GetFromJsonAsync<JsonElement>($"{AlternativesUrl}?maxPrice=25.00");
        Assert.Equal(1, listed.GetArrayLength());
        var item = listed[0];
        Assert.Equal("Legacy EUR", item.GetProperty("name").GetString());
        Assert.Equal("EUR", item.GetProperty("currency").GetString());
        Assert.Equal((4, 100m, 0m, 100m), (item.GetProperty("quantity").GetInt32(),
            item.GetProperty("totalCost").GetDecimal(), item.GetProperty("remainingAmount").GetDecimal(),
            item.GetProperty("percentageOfLoss").GetDecimal()));
        Assert.Equal(2, (await consumer.GetFromJsonAsync<JsonElement>(AlternativesUrl)).GetArrayLength());
        var detail = await consumer.GetFromJsonAsync<JsonElement>($"{AlternativesUrl}/{compatible.Id}");
        Assert.Equal("EUR", detail.GetProperty("currency").GetString());

        var compatibleUrl = $"{AlternativesUrl}/{compatible.Id}";
        using var unauthorized = await anonymous.PostAsJsonAsync(AlternativesUrl, Product(null));
        using var unauthorizedUpdate = await anonymous.PutAsJsonAsync(compatibleUrl, Product(null));
        using var forbidden = await consumer.PostAsJsonAsync(AlternativesUrl, Product(null));
        using var forbiddenUpdate = await consumer.PutAsJsonAsync(compatibleUrl, Product(null));
        using var forbiddenDelete = await consumer.DeleteAsync(compatibleUrl);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorizedUpdate.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, forbiddenUpdate.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, forbiddenDelete.StatusCode);

        foreach (var existing in new[] { usd, bgn, invalid })
        {
            var url = $"{AlternativesUrl}/{existing.Id}";
            using var missing = await consumer.GetAsync(url);
            Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
            foreach (var currency in new[] { null, "\"EUR\"" })
            {
                using var conflict = await admin.PutAsJsonAsync(url, Product(currency));
                Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
            }
        }

        foreach (var currency in InvalidCurrencyInputs)
        {
            using var post = await admin.PostAsJsonAsync(AlternativesUrl, Product(currency));
            using var put = await admin.PutAsJsonAsync(compatibleUrl, Product(currency));
            await AssertCurrencyErrorAsync(post);
            await AssertCurrencyErrorAsync(put);
        }
        foreach (var currency in SupportedCurrencyInputs)
        {
            using var post = await admin.PostAsJsonAsync(AlternativesUrl, Product(currency));
            using var put = await admin.PutAsJsonAsync(compatibleUrl, Product(currency));
            Assert.Equal(HttpStatusCode.OK, post.StatusCode);
            Assert.Equal(HttpStatusCode.OK, put.StatusCode);
            var created = await post.Content.ReadFromJsonAsync<JsonElement>();
            var updated = await put.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("EUR", created.GetProperty("currency").GetString());
            Assert.Equal("EUR", updated.GetProperty("currency").GetString());
            var createdId = created.GetProperty("id").GetInt32();
            Assert.True(createdId > 0);
            Assert.NotEqual(compatible.Id, createdId);
            Assert.Equal(compatible.Id, updated.GetProperty("id").GetInt32());
            Assert.Equal("Illustrative example.", created.GetProperty("description").GetString());
            Assert.Equal("Illustrative example.", updated.GetProperty("description").GetString());
            Assert.Equal("https://example.test/product.png", created.GetProperty("imageUrl").GetString());
            Assert.Equal("https://example.test/product.png", updated.GetProperty("imageUrl").GetString());
        }

        await using (var scope = app.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var saved = await database.Alternatives.AsNoTracking().ToListAsync();
            Assert.Equal(9, saved.Count);
            foreach (var existing in new[] { usd, bgn, invalid })
            {
                Assert.Equivalent(existing, Assert.Single(saved, row => row.Id == existing.Id), strict: true);
            }
            Assert.Equal(compatible.Currency, Assert.Single(saved, row => row.Id == compatible.Id).Currency);
            Assert.All(saved.Where(row => row.Id != compatible.Id && row.Name == "Updated product"),
                row => Assert.Equal("EUR", row.Currency));
        }
        using var deleted = await admin.DeleteAsync($"{AlternativesUrl}/{usd.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
    }

    private static JsonObject Transaction(string? currency, decimal amount = 25m) =>
        WithCurrency(new JsonObject
        {
            ["amount"] = amount, ["type"] = "Loss", ["category"] = "Casino", ["transactionDate"] = "2024-02-29"
        }, currency);

    private static JsonObject Product(string? currency) =>
        WithCurrency(new JsonObject
        {
            ["name"] = "Updated product", ["category"] = "Test", ["price"] = 20m,
            ["description"] = "Illustrative example.", ["imageUrl"] = "https://example.test/product.png"
        }, currency);

    private static JsonObject WithCurrency(JsonObject payload, string? currency)
    {
        if (currency is not null)
        {
            payload["currency"] = JsonNode.Parse(currency);
        }
        return payload;
    }

    private static InvestmentScenario Scenario(string name, string currency) =>
        new() { Name = name, Currency = currency, MinimumAmount = 25m, InvestmentIncrement = 25m, AnnualReturnRate = 6m };

    private static JsonElement FindProjection(JsonElement projections, string name) =>
        Assert.Single(projections.EnumerateArray(), item => item.GetProperty("investmentName").GetString() == name);

    private static async Task AssertCurrencyErrorAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains(body.GetProperty("errors").EnumerateObject(),
            property => property.Name.Replace("$.", "").Equals("currency", StringComparison.OrdinalIgnoreCase));
    }

    private static HttpClient CreateAdminClient(WebApplication app, AppUser user)
    {
        var settings = app.Configuration;
        var token = new JwtSecurityTokenHandler().CreateEncodedJwt(new SecurityTokenDescriptor
        {
            Issuer = settings["Jwt:Issuer"],
            Audience = settings["Jwt:Audience"],
            Subject = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, user.Id), new Claim(ClaimTypes.Role, "Admin"),
                new Claim(AccountSessionStamp.Claim, AccountSessionStamp.For(user.SecurityStamp!))]),
            Expires = DateTime.UtcNow.AddMinutes(5),
            SigningCredentials = new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(settings["Jwt:Key"]!)), SecurityAlgorithms.HmacSha512Signature)
        });
        var client = app.GetTestClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }
}
