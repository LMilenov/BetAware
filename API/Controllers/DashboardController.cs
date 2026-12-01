using System.Security.Claims;
using API.DTOs.Dashboard;
using API.Enums;
using API.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class DashboardController(IDashboardService dashboardService)
    : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetDashboard(
        DateTime? startDate,
        DateTime? endDate,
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
            startDate,
            endDate,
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
            await dashboardService.GetMonthlyStatisticsAsync(userId, year ?? DateTime.UtcNow.Year);

        return Ok(statistics);
    }

    [HttpGet("categories")]
    public async Task<IActionResult> GetCategoryStatistics(
    DateTime? startDate,
    DateTime? endDate)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (string.IsNullOrEmpty(userId))
        {
            return Unauthorized();
        }

        var statistics =
            await dashboardService.GetCategoryStatisticsAsync(
                userId,
                startDate,
                endDate
            );

        return Ok(statistics);
    }
}