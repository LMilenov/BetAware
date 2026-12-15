using System.Diagnostics;
using API.Security;
using Microsoft.AspNetCore.Mvc;

namespace API.Operations;

internal sealed class ApiRequestDiagnostics(
    RequestDelegate next, ILogger<ApiRequestDiagnostics> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        var started = Stopwatch.GetTimestamp();
        var traceId = Activity.Current?.TraceId.ToString() ?? context.TraceIdentifier;
        int? loggedStatus = null;
        try
        {
            await next(context);
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
            loggedStatus = StatusCodes.Status499ClientClosedRequest;
            if (!context.Response.HasStarted)
            {
                context.Response.StatusCode = loggedStatus.Value;
            }
        }
        catch (BadHttpRequestException exception) when (exception.StatusCode is >= 400 and < 500)
        {
            loggedStatus = exception.StatusCode;
            if (context.Response.HasStarted)
            {
                context.Abort();
                return;
            }

            context.Response.Clear();
            context.Response.StatusCode = exception.StatusCode;
        }
        catch (Exception exception)
        {
            loggedStatus = StatusCodes.Status500InternalServerError;
            logger.LogError("Unhandled {ExceptionType} for {Route}, trace {TraceId}.",
                exception.GetType().Name, Route(context), traceId);
            if (context.Response.HasStarted)
            {
                context.Abort();
                return;
            }

            context.Response.Clear();
            context.Response.StatusCode = loggedStatus.Value;
            context.Response.Headers.CacheControl = "no-store";
            var problem = new ProblemDetails
            {
                Status = loggedStatus,
                Title = "An unexpected error occurred."
            };
            problem.Extensions["traceId"] = traceId;
            await context.Response.WriteAsJsonAsync(problem, options: null,
                contentType: "application/problem+json", cancellationToken: CancellationToken.None);
        }
        finally
        {
            var status = loggedStatus ?? context.Response.StatusCode;
            // Financial rejections can occur at arbitrary volume. Keep them out of per-request logs.
            if (status != StatusCodes.Status429TooManyRequests || !FinancialRateLimiting.AppliesTo(context))
            {
                logger.LogInformation("HTTP {Method} {Route} returned {StatusCode} in {ElapsedMs:F1} ms, trace {TraceId}.",
                    SafeMethod(context.Request.Method), Route(context), status,
                    Stopwatch.GetElapsedTime(started).TotalMilliseconds, traceId);
            }
        }
    }

    private static string Route(HttpContext context) =>
        (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? "(unmatched)";

    private static string SafeMethod(string method) => method switch
    {
        "GET" or "POST" or "PUT" or "PATCH" or "DELETE" or "HEAD" or "OPTIONS" => method,
        _ => "(other)"
    };
}
