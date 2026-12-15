using System.Globalization;
using System.Net;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;

namespace API.Security;

public static class AccountRateLimiting
{
    public const string LoginPolicy = "AccountLogin";
    public const string RegisterPolicy = "AccountRegister";

    internal const string EmailRequestPolicy = "AccountEmailRequest";
    internal const string EmailCompletionPolicy = "AccountEmailCompletion";
    internal const string PasswordChangePolicy = "AccountPasswordChange";

    public static void AddAccountRateLimiting(this IServiceCollection services)
    {
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(LoginPolicy, context =>
                CreatePartition(context, CreateLoginOptions));
            options.AddPolicy(RegisterPolicy, context =>
                CreatePartition(context, CreateRegistrationOptions));
            options.AddPolicy(EmailRequestPolicy, context =>
                CreatePartition(context, () => CreateOptions(10, TimeSpan.FromMinutes(10), 10)));
            options.AddPolicy(EmailCompletionPolicy, context =>
                CreatePartition(context, () => CreateOptions(20, TimeSpan.FromMinutes(10), 10)));
            options.AddPolicy(PasswordChangePolicy, context =>
                CreatePartition(context, () => CreateOptions(10, TimeSpan.FromMinutes(10), 10)));
            FinancialRateLimiting.AddPolicies(options);

            options.OnRejected = async (context, cancellationToken) =>
            {
                var response = context.HttpContext.Response;
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                {
                    response.Headers.RetryAfter = Math.Max(1, Math.Ceiling(retryAfter.TotalSeconds))
                        .ToString(CultureInfo.InvariantCulture);
                }

                await response.WriteAsJsonAsync(new ProblemDetails
                {
                    Status = StatusCodes.Status429TooManyRequests,
                    Title = "Too many requests.",
                    Detail = "Please wait before trying again."
                }, options: null, contentType: "application/problem+json",
                    cancellationToken: cancellationToken);
            };
        });
    }

    internal static ForwardedHeadersOptions? ReadTrustedProxyOptions(IConfiguration configuration)
    {
        if (new[] { configuration["ForwardedHeaders_Enabled"],
                configuration["ASPNETCORE_FORWARDEDHEADERS_ENABLED"], configuration["DOTNET_FORWARDEDHEADERS_ENABLED"],
                Environment.GetEnvironmentVariable("ASPNETCORE_FORWARDEDHEADERS_ENABLED"),
                Environment.GetEnvironmentVariable("DOTNET_FORWARDEDHEADERS_ENABLED") }
            .Any(value => string.Equals(value, "true", StringComparison.OrdinalIgnoreCase)))
        {
            throw new InvalidOperationException("Blanket forwarded headers are disabled. Configure TrustedProxyHeaders instead.");
        }

        var config = configuration.GetSection("TrustedProxyHeaders");
        var proxies = config.GetSection("KnownProxies").Get<string[]>() ?? [];
        var networks = config.GetSection("KnownNetworks").Get<string[]>() ?? [];
        var forwardLimit = config.GetValue("ForwardLimit", 1);
        if (forwardLimit <= 0)
        {
            throw new InvalidOperationException("TrustedProxyHeaders:ForwardLimit must be positive.");
        }

        if (proxies.Length == 0 && networks.Length == 0)
        {
            return null;
        }

        var options = new ForwardedHeadersOptions
        {
            ForwardedHeaders = ForwardedHeaders.XForwardedFor,
            ForwardLimit = forwardLimit
        };

        // Replace the framework's loopback defaults with the explicit allowlist.
        options.KnownProxies.Clear();
        options.KnownIPNetworks.Clear();
        foreach (var proxy in proxies)
        {
            var address = IPAddress.Parse(proxy);
            if (address.Equals(IPAddress.Any) || address.Equals(IPAddress.IPv6Any))
            {
                throw new InvalidOperationException("A trusted proxy must have a specific IP address.");
            }

            options.KnownProxies.Add(address);
        }

        foreach (var value in networks)
        {
            var network = System.Net.IPNetwork.Parse(value);
            if (network.PrefixLength == 0 || (network.BaseAddress.IsIPv4MappedToIPv6 && network.PrefixLength <= 96))
            {
                throw new InvalidOperationException("A trusted proxy network cannot cover all addresses.");
            }

            options.KnownIPNetworks.Add(network);
        }

        return options;
    }

    internal static SlidingWindowRateLimiterOptions CreateLoginOptions() =>
        CreateOptions(10, TimeSpan.FromMinutes(1), 6);

    internal static SlidingWindowRateLimiterOptions CreateRegistrationOptions() =>
        CreateOptions(5, TimeSpan.FromMinutes(10), 10);

    private static RateLimitPartition<string> CreatePartition(
        HttpContext context, Func<SlidingWindowRateLimiterOptions> createOptions)
    {
        var address = context.Connection.RemoteIpAddress;
        if (address?.IsIPv4MappedToIPv6 == true)
        {
            address = address.MapToIPv4();
        }

        return RateLimitPartition.GetSlidingWindowLimiter(address?.ToString() ?? "unknown", _ => createOptions());
    }

    internal static SlidingWindowRateLimiterOptions CreateOptions(int permitLimit, TimeSpan window, int segments) =>
        new()
        {
            PermitLimit = permitLimit,
            Window = window,
            SegmentsPerWindow = segments,
            QueueLimit = 0,
            AutoReplenishment = true
        };
}
