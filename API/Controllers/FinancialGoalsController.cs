using System.Globalization;
using System.Security.Claims;
using API.DTOs.FinancialGoals;
using API.Services;
using API.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.ModelBinding;

namespace API.Controllers;

[ApiController]
[Authorize]
[Route("api/financial-goals")]
[FinancialGoalsValidation]
public sealed class FinancialGoalsController(FinancialGoalsService goals, TimeProvider clock) : ControllerBase
{
    internal const int MaximumBodyBytes = 8192;

    [HttpGet]
    [EnableRateLimiting(FinancialRateLimiting.Read)]
    public Task<IActionResult> List(CancellationToken ct) =>
        Run(async owner => Ok(await goals.ListAsync(owner, Calendar().Today, ct)));

    [HttpGet("dashboard-summary")]
    [EnableRateLimiting(FinancialRateLimiting.Read)]
    public Task<IActionResult> Summary(CancellationToken ct) =>
        Run(async owner => Ok(await goals.SummaryAsync(owner, Calendar().Today, ct)));

    [HttpGet("{goalId}")]
    [EnableRateLimiting(FinancialRateLimiting.Read)]
    public Task<IActionResult> Get(Guid goalId, CancellationToken ct) =>
        Run(async owner => Ok(await goals.GetAsync(owner, goalId, Calendar().Today, ct)));

    [HttpPost]
    [EnableRateLimiting(FinancialRateLimiting.Write)]
    [RequestSizeLimit(MaximumBodyBytes)]
    public Task<IActionResult> Create(CreateFinancialGoalDto input, CancellationToken ct) => Run(async owner =>
    {
        var (today, now) = Calendar();
        var result = await goals.CreateAsync(owner, input, today, now, ct);
        return result.Created ? CreatedAtAction(nameof(Get), new { goalId = result.Value.Id }, result.Value) : Ok(result.Value);
    });

    [HttpPut("{goalId}")]
    [EnableRateLimiting(FinancialRateLimiting.Write)]
    [RequestSizeLimit(MaximumBodyBytes)]
    public Task<IActionResult> Update(Guid goalId, UpdateFinancialGoalDto input, CancellationToken ct) => Run(async owner =>
    {
        var (today, now) = Calendar();
        return Ok(await goals.UpdateAsync(owner, goalId, input, Precondition(), today, now, ct));
    });

    [HttpDelete("{goalId}")]
    [EnableRateLimiting(FinancialRateLimiting.Write)]
    public Task<IActionResult> Delete(Guid goalId, CancellationToken ct) => Run(async owner =>
    {
        await goals.DeleteAsync(owner, goalId, Precondition(), ct);
        return NoContent();
    });

    [HttpGet("{goalId}/contributions")]
    [EnableRateLimiting(FinancialRateLimiting.Read)]
    public Task<IActionResult> History(Guid goalId, CancellationToken ct) => Run(async owner =>
    {
        var pageSize = 20;
        if (Request.Query.TryGetValue("pageSize", out var sizes) &&
            (sizes.Count != 1 || !int.TryParse(sizes[0], NumberStyles.None, CultureInfo.InvariantCulture, out pageSize) ||
             pageSize is < 1 or > 50))
            throw new GoalApiException(400, "invalid_page_size", "Enter a page size from 1 to 50.", "pageSize");

        string? cursor = null;
        if (Request.Query.TryGetValue("cursor", out var cursors))
            cursor = cursors.Count == 1 ? cursors[0] ?? "" : "";
        return Ok(await goals.HistoryAsync(owner, goalId, pageSize, cursor, ct));
    });

    [HttpGet("{goalId}/contributions/{contributionId}")]
    [EnableRateLimiting(FinancialRateLimiting.Read)]
    public Task<IActionResult> GetContribution(Guid goalId, Guid contributionId, CancellationToken ct) =>
        Run(async owner => Ok(await goals.GetContributionAsync(owner, goalId, contributionId, ct)));

    [HttpPost("{goalId}/contributions")]
    [EnableRateLimiting(FinancialRateLimiting.Write)]
    [RequestSizeLimit(MaximumBodyBytes)]
    public Task<IActionResult> CreateContribution(Guid goalId, CreateGoalContributionDto input, CancellationToken ct) =>
        Run(async owner =>
        {
            var (today, now) = Calendar();
            var result = await goals.CreateContributionAsync(owner, goalId, input, Precondition(), today, now, ct);
            return result.Created
                ? CreatedAtAction(nameof(GetContribution), new { goalId, contributionId = result.Value.Contribution.Id }, result.Value)
                : Ok(result.Value);
        });

    [HttpPut("{goalId}/contributions/{contributionId}")]
    [EnableRateLimiting(FinancialRateLimiting.Write)]
    [RequestSizeLimit(MaximumBodyBytes)]
    public Task<IActionResult> UpdateContribution(Guid goalId, Guid contributionId, UpdateGoalContributionDto input,
        CancellationToken ct) => Run(async owner =>
    {
        var (today, now) = Calendar();
        return Ok(await goals.UpdateContributionAsync(owner, goalId, contributionId, input, Precondition(), today, now, ct));
    });

    [HttpDelete("{goalId}/contributions/{contributionId}")]
    [EnableRateLimiting(FinancialRateLimiting.Write)]
    public Task<IActionResult> DeleteContribution(Guid goalId, Guid contributionId, CancellationToken ct) => Run(async owner =>
    {
        var (today, now) = Calendar();
        return Ok(await goals.DeleteContributionAsync(owner, goalId, contributionId, Precondition(), today, now, ct));
    });

    private async Task<IActionResult> Run(Func<string, Task<IActionResult>> action)
    {
        var owner = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(owner))
            return Challenge();
        try
        {
            return await action(owner);
        }
        catch (GoalApiException error)
        {
            if (error.Status == 401)
                return Challenge();

            if (error.Field is { } field)
            {
                var state = new ModelStateDictionary();
                state.AddModelError(field, error.Message);
                var validation = new ValidationProblemDetails(state) { Status = error.Status };
                validation.Extensions["code"] = error.Code;
                return new ObjectResult(validation) { StatusCode = error.Status, ContentTypes = { "application/problem+json" } };
            }
            return Problem(title: error.Message, statusCode: error.Status,
                extensions: new Dictionary<string, object?> { ["code"] = error.Code });
        }
    }

    private Microsoft.Extensions.Primitives.StringValues Precondition() =>
        Request.Headers.TryGetValue("If-Match", out var value) && value.Count == 0 ? new("") : value;

    private (DateOnly Today, DateTimeOffset Now) Calendar()
    {
        var zone = TimeZoneInfo.Utc;
        if (Request.Query.TryGetValue("timeZone", out var zones) &&
            (zones.Count != 1 || zones[0] is not { Length: > 0 and <= 100 } name ||
             name.Any(character => !char.IsAsciiLetterOrDigit(character) && character is not ('/' or '_' or '-' or '+' or '.')) ||
             !TimeZoneInfo.TryFindSystemTimeZoneById(name, out zone) || (!zone.HasIanaId && name != "UTC")))
            throw new GoalApiException(400, "invalid_time_zone", "Enter a supported IANA time zone.", "timeZone");

        var now = clock.GetUtcNow().ToUniversalTime();
        return (DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime), now);
    }
}

[AttributeUsage(AttributeTargets.Class)]
internal sealed class FinancialGoalsValidationAttribute : Attribute, IResourceFilter, IActionFilter, IOrderedFilter
{
    // Use safe, endpoint-local errors before the default ApiController model-state filter.
    public int Order => -2001;

    public void OnResourceExecuting(ResourceExecutingContext context)
    {
        var request = context.HttpContext.Request;
        if (context.ActionDescriptor.EndpointMetadata.OfType<RequestSizeLimitAttribute>().Any() &&
            request.ContentLength > FinancialGoalsController.MaximumBodyBytes)
        {
            var problem = new ProblemDetails { Status = 413, Title = "The request body is too large." };
            problem.Extensions["code"] = "request_too_large";
            context.Result = Result(problem);
        }
    }

    public void OnResourceExecuted(ResourceExecutedContext context) { }
    public void OnActionExecuted(ActionExecutedContext context) { }

    public void OnActionExecuting(ActionExecutingContext context)
    {
        if (context.ModelState.IsValid)
            return;
        var safeState = new ModelStateDictionary();
        foreach (var (key, entry) in context.ModelState)
        {
            if (entry.Errors.Count == 0)
                continue;
            var field = key.TrimStart('$', '.').ToLowerInvariant() switch
            {
                "name" => "name",
                "description" => "description",
                "category" => "category",
                "targetamount" => "targetAmount",
                "targetdate" => "targetDate",
                "requestid" => "requestId",
                "amount" => "amount",
                "contributiondate" => "contributionDate",
                "note" => "note",
                "goalid" => "goalId",
                "contributionid" => "contributionId",
                _ => "request"
            };
            safeState.AddModelError(field, $"Enter a valid {field} value.");
        }
        var problem = new ValidationProblemDetails(safeState) { Status = 400, Title = "The request is invalid." };
        problem.Extensions["code"] = "invalid_request";
        context.Result = Result(problem);
    }

    private static ObjectResult Result(ProblemDetails problem) => new(problem)
    {
        StatusCode = problem.Status,
        ContentTypes = { "application/problem+json" }
    };
}
