using System.Security.Claims;
using API.Security;
using API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace API.Controllers;

[ApiController]
[Authorize]
[Route("api/smart-insights")]
public sealed class SmartInsightsController(SmartInsightsService insights, TimeProvider clock) : ControllerBase
{
    [HttpGet]
    [EnableRateLimiting(FinancialRateLimiting.Read)]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        var owner = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(owner))
            return Challenge();

        var zone = TimeZoneInfo.Utc;
        if (Request.Query.TryGetValue("timeZone", out var zones) &&
            (zones.Count != 1 || zones[0] is not { Length: > 0 and <= 100 } name ||
             name.Any(character => !char.IsAsciiLetterOrDigit(character) && character is not ('/' or '_' or '-' or '+' or '.')) ||
             !TimeZoneInfo.TryFindSystemTimeZoneById(name, out zone) || (!zone.HasIanaId && name != "UTC")))
            return Problem(title: "Enter a supported IANA time zone.", statusCode: 400,
                extensions: new Dictionary<string, object?> { ["code"] = "invalid_time_zone" });

        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), zone).DateTime);
        return Ok(await insights.GetAsync(owner, today, ct));
    }
}
