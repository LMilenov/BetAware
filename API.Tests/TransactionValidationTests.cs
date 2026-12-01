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

    private static async Task<WebApplication> StartAsync()
    {
        var port = ushort.Parse(Environment.GetEnvironmentVariable("BETAWARE_TEST_POSTGRES_PORT")!);
        var app = await AccountLockoutTests.StartAsync(builder => builder.Configuration["ConnectionStrings:DefaultConnection"] =
            $"Host=127.0.0.1;Port={port};Database=betaware_transactions_{Guid.NewGuid():N};Username=postgres;SSL Mode=Disable;Pooling=false");
        await using var scope = app.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.False(database.Database.HasPendingModelChanges());
        await database.Database.EnsureCreatedAsync();
        await InvestmentScenarioSeeder.SeedAsync(scope.ServiceProvider);
        return app;
    }

    private static async Task<AppUser> CreateUserAsync(WebApplication app, string email)
    {
        var user = await AccountLockoutTests.CreateUserAsync(app, email);
        await using var scope = app.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.Users.Add(user);
        await database.SaveChangesAsync();
        return user;
    }

    private static async Task<HttpClient> SignInAsync(WebApplication app, AppUser user)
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
            message.StartsWith("Select", StringComparison.Ordinal), message);
        return message;
    }
}
