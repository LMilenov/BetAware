using System.Security.Claims;
using API.Services;
using API.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Mvc.ModelBinding;

namespace API.Controllers;

[ApiController]
[Authorize]
[Route("api/what-if")]
public sealed class WhatIfController(WhatIfHistoricalBaselineService baseline, TimeProvider clock) : ControllerBase
{
    [HttpGet("historical-baseline")]
    [EnableRateLimiting(FinancialRateLimiting.Read)]
    public async Task<IActionResult> HistoricalBaseline(CancellationToken ct)
    {
        var owner = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(owner))
            return Challenge();

        var zone = TimeZoneInfo.Utc;
        if (Request.Query.TryGetValue("timeZone", out var zones) &&
            (zones.Count != 1 || zones[0] is not { Length: > 0 and <= 100 } name ||
             name.Any(character => !char.IsAsciiLetterOrDigit(character) && character is not ('/' or '_' or '-' or '+' or '.')) ||
             !TimeZoneInfo.TryFindSystemTimeZoneById(name, out zone) || (!zone.HasIanaId && name != "UTC")))
        {
            var state = new ModelStateDictionary();
            state.AddModelError("timeZone", "Enter a supported IANA time zone.");
            var problem = new ValidationProblemDetails(state) { Status = 400 };
            problem.Extensions["code"] = "invalid_time_zone";
            return new ObjectResult(problem) { StatusCode = 400, ContentTypes = { "application/problem+json" } };
        }

        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), zone).DateTime);
        return Ok(await baseline.GetAsync(owner, today, ct));
    }
}
