using System.Net;
using System.Text.Json;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using API.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace API.Tests;

public class AccountRateLimitingTests
{
    private const string Origin = "http://localhost:4200";
    private const string Login = "/api/account/login";
    private const string Register = "/api/account/register";
    private const string Client = "192.0.2.1";
    private const string Proxy = "192.0.2.100";

    [Fact]
    public async Task EnforcesSeparatePoliciesAndDoesNotLimitOtherRoutesOrPreflight()
    {
        await using var app = await StartAsync();
        var server = app.GetTestServer();

        await ExhaustAsync(server, Login, 10);
        var rejected = await SendAsync(server, Login);
        Assert.Equal(429, rejected.Response.StatusCode);
        Assert.Equal("application/problem+json", rejected.Response.ContentType);
        Assert.Equal(Origin, rejected.Response.Headers.AccessControlAllowOrigin.ToString());
        Assert.Contains("Retry-After", rejected.Response.Headers.AccessControlExposeHeaders.ToString());
        if (rejected.Response.Headers.TryGetValue("Retry-After", out var retryAfter))
        {
            Assert.True(int.TryParse(retryAfter.ToString(), out var seconds) && seconds > 0);
        }

        using var problem = await JsonDocument.ParseAsync(rejected.Response.Body);
        Assert.Equal(429, problem.RootElement.GetProperty("status").GetInt32());

        await ExhaustAsync(server, Register, 5);
        Assert.Equal(429, (await SendAsync(server, Register)).Response.StatusCode);
        Assert.Equal(400, (await SendAsync(server, Login, "192.0.2.2")).Response.StatusCode);
        Assert.Equal(200, (await SendAsync(server, "/unrelated")).Response.StatusCode);

        var preflight = await SendAsync(server, Login, method: "OPTIONS");
        Assert.Equal(204, preflight.Response.StatusCode);
        Assert.Equal(Origin, preflight.Response.Headers.AccessControlAllowOrigin.ToString());
    }

    [Fact]
    public async Task IgnoresForwardedHeadersFromUntrustedSourcesAndNormalizesMappedAddresses()
    {
        await using var app = await StartAsync(trustProxy: true);
        var server = app.GetTestServer();

        await ExhaustAsync(server, Login, 10);
        Assert.Equal(429, (await SendAsync(server, Login, $"::ffff:{Client}", "192.0.2.2")).Response.StatusCode);
        Assert.Equal(400, (await SendAsync(server, Login, "192.0.2.2")).Response.StatusCode);
    }

    [Fact]
    public async Task UsesClientAddressFromTrustedProxyAndIgnoresUnverifiedEarlierHops()
    {
        await using var app = await StartAsync(trustProxy: true);
        var server = app.GetTestServer();

        await ExhaustAsync(server, Login, 10, Proxy, Client);
        Assert.Equal(429, (await SendAsync(server, Login, Proxy, $"192.0.2.3, {Client}")).Response.StatusCode);
        Assert.Equal(400, (await SendAsync(server, Login, Proxy, "192.0.2.2")).Response.StatusCode);
    }

    [Theory]
    [InlineData("KnownProxies:0", "invalid-address")]
    [InlineData("KnownNetworks:0", "192.0.2.0/33")]
    [InlineData("KnownNetworks:0", "0.0.0.0/0")]
    [InlineData("ForwardLimit", "0")]
    [InlineData("ForwardLimit", "-1")]
    [InlineData("ForwardLimit", "invalid-number")]
    public void InvalidProxyConfigurationRejectsApplicationComposition(string key, string value)
    {
        var builder = CreateBuilder();
        builder.Configuration[$"TrustedProxyHeaders:{key}"] = value;

        var error = Record.Exception(() => Program.BuildApplication(builder));
        Assert.True(error is FormatException or InvalidOperationException, error?.ToString());
    }

    [Theory]
    [InlineData("ForwardedHeaders_Enabled")]
    [InlineData("ASPNETCORE_FORWARDEDHEADERS_ENABLED")]
    [InlineData("DOTNET_FORWARDEDHEADERS_ENABLED")]
    public void BlanketForwardedHeadersAreRejected(string key)
    {
        var builder = CreateBuilder();
        builder.Configuration[key] = "true";
        Assert.Throws<InvalidOperationException>(() => Program.BuildApplication(builder));
    }

    [Fact]
    public async Task EmptyProxyAllowlistIgnoresForwardedHeaders()
    {
        await using var app = await StartAsync();
        var server = app.GetTestServer();
        await ExhaustAsync(server, Login, 10);
        Assert.Equal(429, (await SendAsync(server, Login, Client, "192.0.2.2")).Response.StatusCode);
    }

    [Fact]
    public async Task MissingClientAddressUsesSharedFallbackPartition()
    {
        await using var app = await StartAsync(trustProxy: true);
        var server = app.GetTestServer();
        await ExhaustAsync(server, Login, 10, ip: null);
        Assert.Equal(429, (await SendAsync(server, Login, null, Client)).Response.StatusCode);
        Assert.Equal(400, (await SendAsync(server, Login, Client)).Response.StatusCode);
    }

    [Fact]
    public async Task TrustedCidrAndMultipleHopsResolveTheClientAddress()
    {
        const string upstreamProxy = "192.0.2.101";
        await using var app = await StartAsync(config =>
        {
            config["TrustedProxyHeaders:KnownNetworks:0"] = "192.0.2.96/28";
            config["TrustedProxyHeaders:ForwardLimit"] = "2";
        });
        var server = app.GetTestServer();
        await ExhaustAsync(server, Login, 10, Proxy, $"{Client}, {upstreamProxy}");
        Assert.Equal(429, (await SendAsync(server, Login, Proxy, $"192.0.2.3, {Client}, {upstreamProxy}")).Response.StatusCode);
        Assert.Equal(400, (await SendAsync(server, Login, Proxy, $"192.0.2.2, {upstreamProxy}")).Response.StatusCode);
    }

    [Theory]
    [InlineData(false, 10, 1, 6)]
    [InlineData(true, 5, 10, 10)]
    public void SlidingWindowRecoversPermitsAtTheirSegmentBoundaries(
        bool registration, int permits, int minutes, int segments)
    {
        var options = registration
            ? AccountRateLimiting.CreateRegistrationOptions()
            : AccountRateLimiting.CreateLoginOptions();
        Assert.Equal(permits, options.PermitLimit);
        Assert.Equal(TimeSpan.FromMinutes(minutes), options.Window);
        Assert.Equal(segments, options.SegmentsPerWindow);
        Assert.Equal(0, options.QueueLimit);
        Assert.True(options.AutoReplenishment);

        // A one-tick window makes the segment period zero for manual advancement.
        // Each TryReplenish then advances exactly one segment without a wall-clock wait.
        options.Window = TimeSpan.FromTicks(1);
        options.AutoReplenishment = false;
        using var limiter = new SlidingWindowRateLimiter(options);
        Assert.True(limiter.AttemptAcquire(permits - 1).IsAcquired);
        Assert.True(limiter.TryReplenish());
        Assert.True(limiter.AttemptAcquire().IsAcquired);
        for (var segment = 1; segment < segments; segment++)
        {
            Assert.False(limiter.AttemptAcquire().IsAcquired);
            if (segment + 1 < segments)
            {
                Assert.True(limiter.TryReplenish());
            }
        }

        Assert.True(limiter.TryReplenish());
        Assert.Equal(permits - 1, limiter.GetStatistics()?.CurrentAvailablePermits);
        Assert.True(limiter.TryReplenish());
        Assert.Equal(permits, limiter.GetStatistics()?.CurrentAvailablePermits);
    }

    [Fact]
    public async Task RetryAfterIsReturnedAndExposedWhenTheLeaseSuppliesIt()
    {
        await using var app = await StartAsync(configureServices: services =>
            services.PostConfigure<RateLimiterOptions>(options =>
                options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(_ =>
                    RateLimitPartition.GetFixedWindowLimiter("test", _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 1,
                        QueueLimit = 0,
                        Window = TimeSpan.FromMinutes(1)
                    }))));
        var server = app.GetTestServer();
        Assert.Equal(400, (await SendAsync(server, Login)).Response.StatusCode);
        var response = (await SendAsync(server, Login)).Response;
        Assert.Equal(429, response.StatusCode);
        Assert.True(int.TryParse(response.Headers.RetryAfter.ToString(), out var seconds) && seconds > 0);
        Assert.Contains("Retry-After", response.Headers.AccessControlExposeHeaders.ToString());
    }

    private static WebApplicationBuilder CreateBuilder()
    {
        // Use the real application composition with only in-memory test configuration.
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            ApplicationName = typeof(Program).Assembly.GetName().Name,
            EnvironmentName = "Testing"
        });
        builder.Configuration.Sources.Clear();
        builder.Configuration.AddInMemoryCollection();
        builder.Configuration["Jwt:Key"] = Convert.ToHexString(
            System.Security.Cryptography.RandomNumberGenerator.GetBytes(32));
        builder.Configuration["Jwt:Issuer"] = "rate-limit-test-issuer";
        builder.Configuration["Jwt:Audience"] = "rate-limit-test-audience";
        builder.WebHost.UseTestServer();
        builder.Services.Configure<MvcOptions>(options => options.Filters.Add(new StubAccountAction()));
        return builder;
    }

    private static Task<WebApplication> StartAsync(bool trustProxy) =>
        StartAsync(configure: config =>
        {
            if (trustProxy)
            {
                config["TrustedProxyHeaders:KnownProxies:0"] = Proxy;
            }
        });

    private static async Task<WebApplication> StartAsync(
        Action<IConfiguration>? configure = null, Action<IServiceCollection>? configureServices = null)
    {
        var builder = CreateBuilder();
        configure?.Invoke(builder.Configuration);
        configureServices?.Invoke(builder.Services);
        // Program runs seeders outside BuildApplication. The test host never enters that path.
        var app = Program.BuildApplication(builder);
        app.MapPost("/unrelated", () => Results.Ok());
        await app.StartAsync();
        return app;
    }

    private sealed class StubAccountAction : IResourceFilter
    {
        public void OnResourceExecuting(ResourceExecutingContext context) =>
            context.Result = new BadRequestResult();

        public void OnResourceExecuted(ResourceExecutedContext context) { }
    }

    private static async Task ExhaustAsync(TestServer server, string path, int count,
        string? ip = Client, string? forwardedFor = null)
    {
        for (var i = 0; i < count; i++)
        {
            Assert.Equal(400, (await SendAsync(server, path, ip, forwardedFor)).Response.StatusCode);
        }
    }

    private static Task<HttpContext> SendAsync(TestServer server, string path, string? ip = Client,
        string? forwardedFor = null, string method = "POST")
    {
        return server.SendAsync(context =>
        {
            context.Connection.RemoteIpAddress = ip is null ? null : IPAddress.Parse(ip);
            context.Request.Method = method;
            context.Request.Path = path;
            context.Request.Headers.Origin = Origin;
            if (method == "OPTIONS")
            {
                context.Request.Headers.AccessControlRequestMethod = "POST";
            }
            if (forwardedFor is not null)
            {
                context.Request.Headers["X-Forwarded-For"] = forwardedFor;
            }
        });
    }
}
