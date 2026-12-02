using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Logging;
using Xunit;

namespace API.Tests;

public class ApiRequestDiagnosticsTests
{
    [Fact]
    public async Task FailureReturnsSafeProblemWithMatchingLogTrace()
    {
        const string privateValue = "private-input-sentinel";
        var logs = new CaptureLogger();
        await using var app = await AccountLockoutTests.StartAsync(
            builder =>
            {
                builder.Environment.EnvironmentName = "Production";
                builder.Logging.AddProvider(logs);
            },
            host => host.MapGet("/diagnostics/{name}", () => Fail(privateValue)));
        using var client = app.GetTestClient();
        using var response = await client.GetAsync($"/diagnostics/{privateValue}?query={privateValue}");
        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        Assert.True(response.Headers.CacheControl?.NoStore);

        var body = await response.Content.ReadAsStringAsync();
        using var json = JsonDocument.Parse(body);
        var trace = json.RootElement.GetProperty("traceId").GetString();
        Assert.False(string.IsNullOrWhiteSpace(trace));
        Assert.DoesNotContain(privateValue, body);
        Assert.DoesNotContain(nameof(InvalidOperationException), body);

        var entries = logs.Lines.ToArray();
        Assert.Equal(2, entries.Length);
        Assert.All(entries, line =>
        {
            Assert.Contains(trace!, line);
            Assert.Contains("/diagnostics/{name}", line);
            Assert.DoesNotContain(privateValue, line);
        });
    }

    [Fact]
    public async Task ExpectedValidationAndAuthorizationStatusesArePreserved()
    {
        await using var app = await AccountLockoutTests.StartAsync();
        using var client = app.GetTestClient();
        using var invalidJson = new StringContent("{", Encoding.UTF8, "application/json");
        using var bad = await client.PostAsync("/api/account/login", invalidJson);
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.Equal("application/problem+json", bad.Content.Headers.ContentType?.MediaType);
        var validation = await bad.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(validation.TryGetProperty("errors", out _));

        using var denied = await client.GetAsync("/api/alternatives/catalog");
        Assert.Equal(HttpStatusCode.Unauthorized, denied.StatusCode);
        Assert.Equal("Bearer", Assert.Single(denied.Headers.WwwAuthenticate).Scheme);
        Assert.True(denied.Headers.CacheControl?.NoStore);
        Assert.Equal("nosniff", Assert.Single(denied.Headers.GetValues("X-Content-Type-Options")));
        Assert.Equal("no-referrer", Assert.Single(denied.Headers.GetValues("Referrer-Policy")));
    }

    [Fact]
    public async Task RequestCancellationIsNeverLoggedAsUnexpectedFailure()
    {
        var logs = new CaptureLogger();
        await using var app = await AccountLockoutTests.StartAsync(
            builder => builder.Logging.AddProvider(logs),
            host => host.MapGet("/diagnostics/cancelled", (HttpContext context) =>
            {
                context.RequestAborted = new CancellationToken(canceled: true);
                context.RequestAborted.ThrowIfCancellationRequested();
                return Results.Ok();
            }));
        using var client = app.GetTestClient();
        using var response = await client.GetAsync("/diagnostics/cancelled");
        Assert.Equal(499, (int)response.StatusCode);
        Assert.Contains("returned 499", Assert.Single(logs.Lines));
    }

    [Fact]
    public async Task ServerRequestRejectionPreservesStatusWithoutInternalDetails()
    {
        await using var app = await AccountLockoutTests.StartAsync(mapEndpoints: host =>
            host.MapPost("/diagnostics/oversized", () => RejectBody()));
        using var client = app.GetTestClient();
        using var response = await client.PostAsync("/diagnostics/oversized", null);
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
        Assert.Empty(await response.Content.ReadAsStringAsync());
    }

    private static IResult RejectBody() =>
        throw new BadHttpRequestException("private request diagnostic", StatusCodes.Status413PayloadTooLarge);

    private static IResult Fail(string message) => throw new InvalidOperationException(message);

    private sealed class CaptureLogger : ILoggerProvider, ILogger
    {
        public System.Collections.Concurrent.ConcurrentQueue<string> Lines { get; } = new();
        public ILogger CreateLogger(string categoryName) => categoryName == "API.Operations.ApiRequestDiagnostics"
            ? this : Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance;
        public bool IsEnabled(LogLevel logLevel) => true;
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter) => Lines.Enqueue(formatter(state, exception));
        public void Dispose() { }
    }
}
