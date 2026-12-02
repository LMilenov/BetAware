using System.Net;
using System.Net.Sockets;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace API.Tests;

public class HealthEndpointTests
{
    [InvestmentAllocationTests.PostgresFact]
    public async Task AnonymousReadinessSucceedsWithIsolatedPostgres()
    {
        var port = ushort.Parse(Environment.GetEnvironmentVariable("BETAWARE_TEST_POSTGRES_PORT")!);
        await using var app = await StartAsync(port);
        using var client = app.GetTestClient();
        await AssertHealthAsync(client, "/health/live", HttpStatusCode.OK, "Healthy");
        await AssertHealthAsync(client, "/health/ready", HttpStatusCode.OK, "Healthy");
    }

    [Fact]
    public async Task LivenessIgnoresDatabaseAndReadinessDoesNotDiscloseDatabaseErrors()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();

        await using var app = await StartAsync(port);
        using var client = app.GetTestClient();
        for (var attempt = 0; attempt < 12; attempt++)
        {
            await AssertHealthAsync(client, "/health/live", HttpStatusCode.OK, "Healthy");
        }
        await AssertHealthAsync(client, "/health/ready", HttpStatusCode.ServiceUnavailable, "Unhealthy");
    }

    [Fact]
    public async Task MalformedProbeConfigurationReturnsSafeUnavailableResponse()
    {
        await using var app = await StartAsync(0, "private-malformed-value");
        using var client = app.GetTestClient();
        await AssertHealthAsync(client, "/health/live", HttpStatusCode.OK, "Healthy");
        await AssertHealthAsync(client, "/health/ready", HttpStatusCode.ServiceUnavailable, "Unhealthy");
    }

    [Fact]
    public async Task ReadinessHasABoundedDeadlineWhenPostgresDoesNotRespond()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        await using var app = await StartAsync(port);
        using var client = app.GetTestClient();
        using var safetyDeadline = new CancellationTokenSource(TimeSpan.FromSeconds(8));

        var response = client.GetAsync("/health/ready", safetyDeadline.Token);
        using var socket = await listener.AcceptTcpClientAsync(safetyDeadline.Token);
        using var result = await response;
        Assert.Equal(HttpStatusCode.ServiceUnavailable, result.StatusCode);
        Assert.Equal("Unhealthy", await result.Content.ReadAsStringAsync(safetyDeadline.Token));
    }

    [Fact]
    public async Task CancellingReadinessCancelsTheClientRequest()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        await using var app = await StartAsync(port);
        using var client = app.GetTestClient();
        using var cancellation = new CancellationTokenSource(TimeSpan.FromSeconds(8));

        var result = client.GetAsync("/health/ready", cancellation.Token);
        using var socket = await listener.AcceptTcpClientAsync(cancellation.Token);
        cancellation.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await result);
    }

    private static async Task AssertHealthAsync(HttpClient client, string path, HttpStatusCode status, string body)
    {
        using var response = await client.GetAsync(path);
        Assert.Equal(status, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoStore);
        Assert.Equal(body, await response.Content.ReadAsStringAsync());
    }

    private static async Task<WebApplication> StartAsync(int port, string? connection = null)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            ApplicationName = typeof(Program).Assembly.GetName().Name,
            EnvironmentName = "Testing"
        });
        builder.Configuration.Sources.Clear();
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Jwt:Key"] = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32)),
            ["Jwt:Issuer"] = "test-issuer",
            ["Jwt:Audience"] = "test-audience",
            ["ConnectionStrings:DefaultConnection"] =
                connection ?? $"Host=127.0.0.1;Port={port};Database=postgres;Username=postgres;SSL Mode=Disable;Pooling=false;Timeout=15"
        });
        builder.WebHost.UseTestServer();
        var app = Program.BuildApplication(builder);
        await app.StartAsync();
        return app;
    }
}
