using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace API.Security;

internal static class FinancialRateLimiting
{
    internal const string Read = "FinancialRead";
    internal const string Write = "FinancialWrite";

    internal static bool AppliesTo(HttpContext context) =>
        context.GetEndpoint()?.Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName is Read or Write;

    internal static void AddPolicies(RateLimiterOptions options)
    {
        options.AddPolicy(Read, context => Partition(context, permitLimit: 60));
        options.AddPolicy(Write, context => Partition(context, permitLimit: 30));
    }

    private static RateLimitPartition<string> Partition(HttpContext context, int permitLimit)
    {
        var owner = context.User.Identity?.IsAuthenticated == true
            ? context.User.FindFirstValue(ClaimTypes.NameIdentifier)
            : null;

        return string.IsNullOrEmpty(owner)
            ? RateLimitPartition.GetNoLimiter("")
            : RateLimitPartition.GetSlidingWindowLimiter(owner,
                _ => AccountRateLimiting.CreateOptions(permitLimit, TimeSpan.FromMinutes(1), 6));
    }
}
