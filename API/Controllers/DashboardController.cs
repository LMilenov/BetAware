using System.Security.Claims;
using API.DTOs.Dashboard;
using API.DTOs.Transactions;
using API.Enums;
using API.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class DashboardController(IDashboardService dashboardService, TimeProvider clock)
    : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetDashboard(
        [FromQuery] TransactionDateQuery dates,
        TransactionType? type,
        GamblingCategory? category,
        int years = 1)
    {
        if (years < 1 || years > 50)
        {
            return BadRequest("Years must be between 1 and 50.");
        }

        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (string.IsNullOrEmpty(userId))
        {
            return Unauthorized();
        }

        var dashboard = await dashboardService.GetDashboardAsync(
            userId,
            dates.Start,
            dates.End,
            type,
            category,
            years
        );

        return Ok(dashboard);
    }

    [HttpGet("monthly")]
    public async Task<IActionResult> GetMonthlyStatistics(int? year = null)
    {
        if (year is < 2000 or > 2100)
        {
            return BadRequest("Year must be between 2000 and 2100.");
        }

        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (string.IsNullOrEmpty(userId))
        {
            return Unauthorized();
        }

        var statistics =
            await dashboardService.GetMonthlyStatisticsAsync(userId, year ?? clock.GetUtcNow().Year);

        return Ok(statistics);
    }

    [HttpGet("categories")]
    public async Task<IActionResult> GetCategoryStatistics([FromQuery] TransactionDateQuery dates)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (string.IsNullOrEmpty(userId))
        {
            return Unauthorized();
        }

        var statistics =
            await dashboardService.GetCategoryStatisticsAsync(
                userId,
                dates.Start,
                dates.End
            );

        return Ok(statistics);
    }
}